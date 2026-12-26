package provider

import "strings"

// Match the supported languages and lookup order in packages/locales/src/resources.ts.
var locales = []string{"en-US", "zh-CN", "zh-TW"}

var localeAliases = [][2]string{
	{"ar", "ar"}, {"fa", "fa"}, {"cn", "zh-CN"}, {"zh-hans", "zh-CN"}, {"zh-hant", "zh-TW"},
}

// pageLocale returns the language of a page for the "ui_locales" parameter, or
// "" without one.
func pageLocale(asked string) string {
	tags := strings.FieldsFunc(asked, func(c rune) bool { return c == ',' || strings.ContainsRune(" \t\r\n\f\v", c) })
	if asked == "" {
		return ""
	}
	if len(tags) == 0 {
		return "en-US"
	}
	wanted := ""
	for _, alias := range localeAliases {
		if strings.HasPrefix(strings.ToLower(tags[0]), alias[0]) {
			wanted = alias[1]
			break
		}
	}
	if wanted == "" {
		parts := strings.Split(tags[0], "-")
		parts[0] = strings.ToLower(parts[0])
		for i, part := range parts[1:] {
			if len(part) == 2 {
				parts[i+1] = strings.ToUpper(part)
			}
		}
		wanted = strings.Join(parts, "-")
	}
	for _, locale := range locales {
		if strings.HasPrefix(locale, wanted) {
			return locale
		}
	}
	return "en-US"
}
