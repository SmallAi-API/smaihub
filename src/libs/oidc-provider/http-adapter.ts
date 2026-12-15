import { type IncomingMessage, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';

import debug from 'debug';
import { cookies } from 'next/headers';
import { type NextRequest } from 'next/server';
import urlJoin from 'url-join';

import { appEnv } from '@/envs/app';
import { OIDC_DISCOVERY_PATH } from '@/libs/oidc-provider/routes';

import { setRequestIssuer } from './grantIssuer';
import { legacyOidcIssuerUrl, oidcIssuerOrigin } from './issuer';

const log = debug('lobe-oidc:http-adapter');

const methodsWithBody = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * 将 Next.js 请求头转换为标准 Node.js HTTP 头格式
 */
export const convertHeadersToNodeHeaders = (nextHeaders: Headers): Record<string, string> => {
  const headers: Record<string, string> = {};
  nextHeaders.forEach((value, key) => {
    headers[key] = value;
  });
  return headers;
};

/**
 * oidc-provider runs with `proxy = true` and builds every endpoint URL (device
 * verification, discovery endpoints, ...) from the forwarded host. Behind a
 * rewrite such as lobehub.com → the Vercel deployment, that host is the
 * deployment's own domain, so the CLI was told to open `*.vercel.app`. Pin the
 * host to the issuer's origin (see `oidcIssuerOrigin`), which the issuer is built from.
 */
const pinHostToIssuer = (
  headers: Record<string, string>,
  origin: string = oidcIssuerOrigin(),
): Record<string, string> => {
  const issuer = new URL(origin);

  return {
    ...headers,
    'host': issuer.host,
    'x-forwarded-host': issuer.host,
    'x-forwarded-proto': issuer.protocol.replace(':', ''),
  };
};

/**
 * Create a Node.js HTTP request object for OIDC Provider
 * @param req Next.js request object
 */
const DISCOVERY_PROVIDER_PATH = '/.well-known/openid-configuration';

/**
 * The host a request was addressed to. The forwarded host wins: a proxy in front of the app
 * (the lobehub.com gateway) records the host the client asked for there.
 */
const requestedHost = (headers: Record<string, string>) =>
  (headers['x-forwarded-host'] || headers['host'])?.split(',')[0]?.trim().toLowerCase();

/**
 * Once the issuer has moved off APP_URL, discovery asked for on APP_URL's own host still
 * describes the old issuer there: RFC 8414 §3.3 requires a document's `issuer` to equal the
 * issuer its URL was derived from, and clients that discovered the old issuer keep validating
 * against it. Returns that old origin, or undefined when the request is not such a discovery.
 */
const legacyDiscoveryOrigin = (providerPath: string, headers: Record<string, string>) => {
  if (providerPath !== DISCOVERY_PROVIDER_PATH || !appEnv.APP_URL) return;

  const legacy = new URL(appEnv.APP_URL);
  if (legacy.origin === oidcIssuerOrigin()) return;

  return requestedHost(headers) === legacy.host.toLowerCase() ? legacy.origin : undefined;
};

export const createNodeRequest = async (req: NextRequest): Promise<IncomingMessage> => {
  // 构建 URL 对象
  const url = new URL(req.url);

  // 计算相对于前缀的路径
  let providerPath = url.pathname;

  // 确保路径始终以/开头
  if (!providerPath.startsWith('/')) {
    providerPath = '/' + providerPath;
  }

  // Discovery is the one route oidc-provider hardcodes, so it cannot be moved
  // under the `/oidc` prefix the way every other route is. The document lives
  // where clients look for it (`/oidc/.well-known/openid-configuration`, the
  // issuer plus the well-known suffix) and is translated back here.
  if (providerPath === OIDC_DISCOVERY_PATH) {
    providerPath = DISCOVERY_PROVIDER_PATH;
  }

  log('Creating Node.js request from Next.js request');
  log('Original path: %s, Provider path: %s', url.pathname, providerPath);

  const bodyStream =
    methodsWithBody.has(req.method) && req.body && req.headers.get('content-length') !== '0'
      ? Readable.from([Buffer.from(await req.arrayBuffer())])
      : Readable.from([]);

  /**
   * oidc-provider expects a readable Node request and parses supported body types itself.
   * Passing a pre-parsed `body` triggers its upstream parser warning and bypasses raw-body.
   */
  const headers = convertHeadersToNodeHeaders(req.headers);
  const legacyOrigin = legacyDiscoveryOrigin(providerPath, headers);

  const nodeRequest = Object.assign(bodyStream, {
    // Basic properties
    headers: pinHostToIssuer(headers, legacyOrigin),

    method: req.method,
    // Add extra properties expected by the Node.js server
    socket: {
      remoteAddress: req.headers.get('x-forwarded-for') || '127.0.0.1',
    },
    url: providerPath + url.search,
  });

  log('Node.js request created with method %s and path %s', nodeRequest.method, nodeRequest.url);
  // Cast back to IncomingMessage for the function's return signature
  const request = nodeRequest as unknown as IncomingMessage;
  if (legacyOrigin) setRequestIssuer(request, legacyOidcIssuerUrl());
  return request;
};

/**
 * 响应收集器接口，用于捕获 OIDC Provider 的响应
 */
export interface ResponseCollector {
  nodeResponse: ServerResponse;
  readonly responseBody: string | Buffer;
  readonly responseHeaders: Record<string, string | string[]>;
  readonly responseStatus: number;
}

/**
 * 创建用于 OIDC Provider 的 Node.js HTTP 响应对象
 * @param resolvePromise 当响应完成时调用的解析函数
 */
export const createNodeResponse = (resolvePromise: () => void): ResponseCollector => {
  log('Creating Node.js response collector');

  // 存储响应状态的对象
  const state = {
    responseBody: '' as string | Buffer,
    responseHeaders: {} as Record<string, string | string[]>,
    responseStatus: 200,
  };

  let promiseResolved = false;

  const nodeResponse: any = {
    end: (chunk?: string | Buffer) => {
      log('NodeResponse.end called');
      if (chunk) {
        log('NodeResponse.end chunk: %s', typeof chunk === 'string' ? chunk : '(Buffer)');
        // @ts-ignore
        state.responseBody += chunk;
      }

      const locationHeader = state.responseHeaders['location'];
      if (locationHeader && state.responseStatus === 200) {
        log('Location header detected with status 200, overriding to 302');
        state.responseStatus = 302;
      }

      if (!promiseResolved) {
        log('Resolving response promise');
        promiseResolved = true;
        resolvePromise();
      }
    },

    getHeader: (name: string) => {
      const lowerName = name.toLowerCase();
      return state.responseHeaders[lowerName];
    },

    getHeaderNames: () => {
      return Object.keys(state.responseHeaders);
    },

    getHeaders: () => {
      return state.responseHeaders;
    },

    headersSent: false,

    removeHeader: (name: string) => {
      const lowerName = name.toLowerCase();
      log('Removing header: %s', lowerName);
      delete state.responseHeaders[lowerName];
    },

    setHeader: (name: string, value: string | string[]) => {
      const lowerName = name.toLowerCase();
      log('Setting header: %s = %s', lowerName, value);
      state.responseHeaders[lowerName] = value;
    },

    get statusCode() {
      return state.responseStatus;
    },

    set statusCode(status: number) {
      state.responseStatus = status;
    },

    write: (chunk: string | Buffer) => {
      log('NodeResponse.write called with chunk');
      // @ts-ignore
      state.responseBody += chunk;
    },

    writeHead: (status: number, headers?: Record<string, string | string[]>) => {
      log('NodeResponse.writeHead called with status: %d', status);
      state.responseStatus = status;

      if (headers) {
        const lowerCaseHeaders = Object.entries(headers).reduce(
          (acc, [key, value]) => {
            acc[key.toLowerCase()] = value;
            return acc;
          },
          {} as Record<string, string | string[]>,
        );
        state.responseHeaders = { ...state.responseHeaders, ...lowerCaseHeaders };
      }

      (nodeResponse as any).headersSent = true;
    },
  } as unknown as ServerResponse;

  log('Node.js response collector created successfully');

  return {
    nodeResponse,
    get responseBody() {
      return state.responseBody;
    },
    get responseHeaders() {
      return state.responseHeaders;
    },
    get responseStatus() {
      return state.responseStatus;
    },
  };
};

/**
 * 创建用于调用 provider.interactionDetails 的上下文 (req, res)
 * @param uid 交互 ID
 */
export const createContextForInteractionDetails = async (
  uid: string,
): Promise<{ req: IncomingMessage; res: ServerResponse }> => {
  log('Creating context for interaction details for uid: %s', uid);
  const baseUrl = oidcIssuerOrigin();
  log('Using base URL: %s', baseUrl);

  // 从baseUrl提取主机名和协议用于headers
  const parsedUrl = new URL(baseUrl);
  const hostName = parsedUrl.host;
  const protocol = parsedUrl.protocol.replace(':', '');

  // 1. 获取真实的 Cookies
  const cookieStore = await cookies();
  const realCookies: Record<string, string> = {};
  cookieStore.getAll().forEach((cookie) => {
    realCookies[cookie.name] = cookie.value;
  });
  log('Real cookies found: %o', Object.keys(realCookies));

  // 特别检查交互会话cookie
  const interactionCookieName = `_interaction_${uid}`;
  if (realCookies[interactionCookieName]) {
    log('Found interaction session cookie: %s', interactionCookieName);
  } else {
    log('Warning: Interaction session cookie not found: %s', interactionCookieName);
  }

  // 2. 构建包含真实 Cookie 的 Headers
  const headers = new Headers({
    'host': hostName,
    'x-forwarded-host': hostName,
    'x-forwarded-proto': protocol,
  });
  const cookieString = Object.entries(realCookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  if (cookieString) {
    headers.set('cookie', cookieString);
    log('Setting cookie header');
  } else {
    log('No cookies found to set in header');
  }

  // 3. 创建模拟的 NextRequest
  // 注意：这里的 IP, geo, ua 等信息可能是 oidc-provider 某些特性需要的，
  // 如果遇到相关问题，可能需要从真实请求头中提取 (e.g., 'x-forwarded-for', 'user-agent')
  const interactionUrl = urlJoin(baseUrl, `/oauth/consent/${uid}`);
  log('Creating interaction URL: %s', interactionUrl);

  const mockNextRequest = {
    cookies: {
      // 模拟 NextRequestCookies 接口
      get: (name: string) => cookieStore.get(name)?.value,
      getAll: () => cookieStore.getAll(),
      has: (name: string) => cookieStore.has(name),
    },
    geo: {},
    headers,
    ip: '127.0.0.1',
    method: 'GET',
    nextUrl: new URL(interactionUrl),
    page: { name: undefined, params: undefined },
    ua: undefined,
    url: new URL(interactionUrl),
  } as unknown as NextRequest;
  log('Mock NextRequest created for url: %s', mockNextRequest.url);

  // 4. 使用 createNodeRequest 创建模拟的 Node.js IncomingMessage
  // pathPrefix 设置为 '/' 因为我们的 URL 已经是 Provider 期望的路径格式 /interaction/:uid
  const req: IncomingMessage = await createNodeRequest(mockNextRequest);
  // @ts-ignore - 将解析出的 cookies 附加到模拟的 Node.js 请求上
  req.cookies = realCookies;
  log('Node.js IncomingMessage created, attached real cookies');

  // 5. 使用 createNodeResponse 创建模拟的 Node.js ServerResponse
  let resolveFunc: () => void;
  new Promise<void>((resolve) => {
    resolveFunc = resolve;
  });

  const responseCollector: ResponseCollector = createNodeResponse(() => resolveFunc());
  const res: ServerResponse = responseCollector.nodeResponse;
  log('Node.js ServerResponse created');

  return { req, res };
};
