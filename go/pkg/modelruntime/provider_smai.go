package modelruntime

import (
	"strings"

	"github.com/lobehub/lobehub/go/pkg/js"
)

// Mirrors providers/smai. Claude and Grok use the catalog, whereas Gemini and
// DeepSeek can also be selected by an ID supplied at request time.
func routeSMAI(c *conversion, payload, plan *js.Object) (*Request, error) {
	base := c.routerBase()
	if base == "" {
		base = "https://api.smai.ai"
	}
	base = stripPath(base, versionSuffix)
	c.gatewayHeaders(js.Obj("X-Client", "smai.ai"))
	model := js.AsString(payload.Get("model"))
	v1 := joinURL(base, "/v1")
	switch owner := c.routeOwner(payload, []string{"anthropic", "xai"}, []string{"google", "deepseek"}); owner {
	case "anthropic":
		return c.forward(owner, payload, plan, "baseURL", base)
	case "google":
		if !strings.HasSuffix(model, ":image") || model == "gemini-nano-banana-3:image" {
			return c.forward(owner, payload, plan, "baseURL", base)
		}
	case "xai":
		return c.forward(owner, payload, plan, "baseURL", v1)
	case "deepseek":
		return c.forward(owner, payload, plan, "baseURL", v1, "sdkType", "openai")
	}

	c.nested = true
	runtime := openAI
	runtime.useResponsesModels, runtime.alsoResponses = responsesOnlyModels, gptOrO
	runtime.prepare = prepareSMAIResponses
	c.Route.Options = c.Route.Options.Without("chatCompletion").Set("baseURL", v1)
	return c.openAI(runtime, payload, plan)
}

// SMAI applies strict schema validation by default on these two models.
// Preserve explicit choices, including those in namespaces and deferred tools.
func prepareSMAIResponses(body *js.Object) (*js.Object, *js.Object) {
	var headers *js.Object
	if openAI.prepare != nil {
		body, headers = openAI.prepare(body)
	}
	switch body.Get("model") {
	case "gpt-6.2-sol", "gpt-6.2-astra":
		body = smaiTools(body)
		if input, ok := js.AsArray(body.Get("input")); ok {
			body = body.With("input", mapObjects(input, func(item *js.Object) *js.Object {
				if item.Get("type") == "additional_tools" {
					return smaiTools(item)
				}
				return item
			}))
		}
	}
	return body, headers
}

func smaiTools(body *js.Object) *js.Object {
	tools, ok := js.AsArray(body.Get("tools"))
	if !ok {
		return body
	}
	return body.With("tools", mapObjects(tools, func(tool *js.Object) *js.Object {
		if tool.Get("type") == "namespace" {
			return smaiTools(tool)
		}
		if tool.Get("type") == "function" && js.Nullish(tool.Get("strict")) {
			return tool.With("strict", false)
		}
		return tool
	}))
}
