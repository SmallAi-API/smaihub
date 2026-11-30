import debug from 'debug';
import { toMarkdown } from 'mdast-util-to-markdown';
import { type Parent } from 'unist';

const log = debug('lobe-markdown:remark-plugin:node-content');

// The tag parser keeps attribute values literally (no entity decoding), so quote instead of escaping
const quoteAttribute = (value: string) => (value.includes('"') ? `'${value}'` : `"${value}"`);

/**
 * Rebuild the source tag of a node produced by `createRemarkSelfClosingTagPlugin`
 * (e.g. `<mention id="…" name="…" />`), so the re-rendered block content keeps it.
 */
const serializeSelfClosingTag = (tagName: string, properties: Record<string, unknown> = {}) => {
  const attributes = Object.entries(properties)
    .filter(([, value]) => value !== undefined && value !== null && value !== false)
    .map(([key, value]) => (value === true ? key : `${key}=${quoteAttribute(String(value))}`));

  return `<${[tagName, ...attributes].join(' ')} />`;
};

const processNode = (node: any): string => {
  // 处理数学公式节点
  if (node.type === 'inlineMath') {
    return `$${node.value}$`;
  }

  if (node.type === 'link') {
    const text = node.children?.[0] ? processNode(node.children?.[0]) : '';

    return `[${text}](${node.url})`;
  }

  // 处理带有子节点的容器
  if (node.children) {
    const content = node.children.map((element: Parent) => processNode(element)).join('');

    // 处理列表的特殊换行逻辑
    if (node.type === 'list') {
      return `\n${content}\n`;
    }

    // 处理列表项的前缀
    if (node.type === 'listItem') {
      const prefix = node.checked !== null ? `[${node.checked ? 'x' : ' '}] ` : '';
      return `${prefix}${content}`;
    }

    return content;
  }

  // 处理文本节点
  if (node.value) {
    // 保留原始空白字符处理逻辑
    return node.value.replaceAll(/^\s+|\s+$/g, ' ');
  }

  // Custom tag nodes carry no children or value, and mdast has no handler for them
  if (typeof node.data?.hName === 'string' && node.type === node.data.hName) {
    return serializeSelfClosingTag(node.data.hName, node.data.hProperties);
  }

  // Fall back to standard conversion; an unknown node must not break the whole render
  try {
    return toMarkdown(node);
  } catch (error) {
    log('Dropped node without a markdown handler: %s %o', node.type, error);
    return '';
  }
};

export const treeNodeToString = (nodes: Parent[]) => {
  return nodes
    .map((node) => {
      // 处理列表的缩进问题
      if (node.type === 'list') {
        return node.children
          .map((item, index) => {
            const prefix = (node as any).ordered ? `${(node as any).start + index}. ` : '- ';
            return `${prefix}${processNode(item)}`;
          })
          .join('\n');
      }

      return processNode(node);
    })
    .join('\n\n')
    .trim();
};
