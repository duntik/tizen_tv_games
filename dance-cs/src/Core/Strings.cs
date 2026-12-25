// Text of the app's own screens, English and Russian. The site keeps its own texts.
using System.Collections.Generic;

namespace TvDance
{
    public static class Strings
    {
        public static string Lang = "en";

        static readonly Dictionary<string, string[]> T = new Dictionary<string, string[]>
        {
            // key                      English                                        Русский
            ["app"]            = new[] { "Let's Dance", "Танцуем" },
            ["opening"]        = new[] { "Opening justdancenow.com…", "Открываем justdancenow.com…" },
            ["slow"]           = new[] { "Still loading. The internet may be slow.", "Всё ещё загружается. Возможно, медленный интернет." },
            ["splashHint"]     = new[] { "Back: menu · hold Back: exit", "Назад — меню · удерживать Назад — выход" },
            ["unofficial"]     = new[] { "Unofficial TV wrapper for justdancenow.com (Ubisoft).", "Неофициальная оболочка для justdancenow.com (Ubisoft)." },

            ["room"]           = new[] { "Dance Room", "Комната" },
            ["roomHint"]       = new[] { "On the phone: Just Dance Now app → enter this number", "На телефоне: приложение Just Dance Now → введите этот номер" },
            ["roomNone"]       = new[] { "The room number is not found on the page yet — look at the top left of the site.", "Номер комнаты на странице пока не найден — он слева вверху на сайте." },

            ["menu"]           = new[] { "Menu", "Меню" },
            ["m.continue"]     = new[] { "Continue", "Продолжить" },
            ["m.room"]         = new[] { "Show the room number", "Показать номер комнаты" },
            ["m.back"]         = new[] { "Back in the site", "Назад на сайте" },
            ["m.reload"]       = new[] { "Reload the site", "Перезагрузить сайт" },
            ["m.remote"]       = new[] { "Remote: {0}", "Пульт: {0}" },
            ["m.lang"]         = new[] { "Language: English", "Язык: Русский" },
            ["m.agent"]        = new[] { "Site sees: {0}", "Сайт видит: {0}" },
            ["m.advanced"]     = new[] { "Advanced (after restart)", "Для проверки (после перезапуска)" },
            ["m.autoplay"]     = new[] { "Sound without a key press: {0}", "Звук без нажатия кнопки: {0}" },
            ["m.hole"]         = new[] { "Hardware video plane: {0}", "Аппаратный слой видео: {0}" },
            ["m.diag"]         = new[] { "Browser check", "Проверка браузера" },
            ["m.exit"]         = new[] { "Exit", "Выйти" },
            ["on"]             = new[] { "on", "вкл" },
            ["off"]            = new[] { "off", "выкл" },
            ["menuHint"]       = new[] { "Up/Down · OK · Back: close · log: {0}", "Вверх/вниз · OK · Назад — закрыть · журнал: {0}" },

            ["r.auto"]         = new[] { "auto", "авто" },
            ["r.ring"]         = new[] { "focus frame", "рамка" },
            ["r.cursor"]       = new[] { "cursor", "курсор" },
            ["r.site"]         = new[] { "keys to the site", "кнопки сайту" },

            ["a.desktop"]      = new[] { "Windows Chrome", "Windows Chrome" },
            ["a.tv"]           = new[] { "Samsung TV", "телевизор Samsung" },
            ["a.webos"]        = new[] { "LG TV (webOS)", "телевизор LG (webOS)" },
            ["a.mac"]          = new[] { "Mac Chrome", "Mac Chrome" },

            ["t.restart"]      = new[] { "Applies after the app is restarted.", "Включится после перезапуска приложения." },
            ["t.langSite"]     = new[] { "The site switches language after Reload.", "Язык сайта сменится после перезагрузки сайта." },
            ["t.sound"]        = new[] { "Press OK once to turn the sound on", "Нажмите OK, чтобы включить звук" },
            ["t.soundOn"]      = new[] { "Sound is on", "Звук включён" },
            ["t.external"]     = new[] { "This link opens on the phone, not on the TV.", "Эта ссылка открывается на телефоне, а не на телевизоре." },
            ["t.noBack"]       = new[] { "The site has nothing to go back to.", "На сайте некуда возвращаться." },

            ["e.title"]        = new[] { "justdancenow.com did not open", "justdancenow.com не открылся" },
            ["e.body"]         = new[] { "Check that the TV is connected to the internet (Settings → General → Network), then try again.",
                                         "Проверьте, что телевизор подключён к интернету (Настройки → Общие → Сеть), и попробуйте ещё раз." },
            ["e.offline"]      = new[] { "The TV has no network connection.", "У телевизора нет подключения к сети." },
            ["e.details"]      = new[] { "Details: {0}", "Подробности: {0}" },
            ["e.retry"]        = new[] { "Try again", "Повторить" },
            ["e.lang"]         = new[] { "Русский", "English" },
            ["e.exit"]         = new[] { "Exit", "Выйти" },
        };

        public static string Get(string key)
        {
            if (!T.TryGetValue(key, out var v)) return key;
            return Lang == "ru" ? v[1] : v[0];
        }

        public static string Get(string key, string arg) => Get(key).Replace("{0}", arg ?? "");

        /// <summary>"12345" → "12 345", "123456" → "123 456": easier to read across a room.</summary>
        public static string Spaced(string code)
        {
            if (code == null || code.Length < 5) return code;
            int head = code.Length % 3 == 0 ? 3 : code.Length % 3;
            var parts = new List<string> { code.Substring(0, head) };
            for (int i = head; i < code.Length; i += 3) parts.Add(code.Substring(i, 3));
            return string.Join(" ", parts);
        }

        public static IEnumerable<string> Keys => T.Keys;
        public static string[] Raw(string key) => T[key];
    }
}
