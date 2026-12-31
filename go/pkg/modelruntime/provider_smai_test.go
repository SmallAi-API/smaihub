package modelruntime

import (
	"strings"
	"testing"

	"github.com/lobehub/lobehub/go/pkg/js"
)

func TestSMAIRouting(t *testing.T) {
	for _, tc := range []struct{ model, base, url string }{
		{"gpt-6.2-sol", "", "https://api.smai.ai/v1/responses"},
		{"gpt-6.2-astra", "https://relay.test/api/v1/", "https://relay.test/api/v1/responses"},
		{"claude-sonnet-4-5", "https://relay.test/v1", "https://relay.test/v1/messages"},
		{"gemini-custom", "https://relay.test/v1", "https://relay.test/v1beta/models/gemini-custom:"},
		{"gemini-custom:image", "", "https://api.smai.ai/v1/chat/completions"},
		{"deepseek-chat", "", "https://api.smai.ai/v1/chat/completions"},
		{"grok-3", "", "https://api.smai.ai/v1/responses"},
		{"other", "", "https://api.smai.ai/v1/chat/completions"},
	} {
		t.Run(tc.model, func(t *testing.T) {
			call := mediaCall("smai", tc.model, "text", nil)
			call.Route.Options = js.Obj("baseURL", tc.base)
			call.Payload.Set("messages", []any{js.Obj("role", "user", "content", "hi")})
			got, err := Convert(call)
			if err != nil {
				t.Fatal(err)
			}
			if !strings.HasPrefix(got.URL, tc.url) {
				t.Errorf("got %s, want %s", got.URL, tc.url)
			}
		})
	}
	if APITypeOf("smai") != "smai" {
		t.Error("SMAI should keep its router")
	}
}

func TestSMAIToolDefaults(t *testing.T) {
	tools := []any{js.Obj("type", "function"), js.Obj("type", "function", "strict", true)}
	body := js.Obj("model", "gpt-6.2-sol", "tools", tools, "input", []any{
		js.Obj("type", "additional_tools", "tools", []any{js.Obj("type", "namespace", "tools", tools)}),
	})
	got, _ := prepareSMAIResponses(body)
	encoded := string(js.Stringify(got))
	if strings.Count(encoded, `"strict":false`) != 2 || strings.Count(encoded, `"strict":true`) != 2 {
		t.Fatal(encoded)
	}
	other, _ := prepareSMAIResponses(body.With("model", "gpt-4o"))
	if strings.Contains(string(js.Stringify(other)), `"strict":false`) {
		t.Fatal("unexpected strict default on unrelated model")
	}
}
