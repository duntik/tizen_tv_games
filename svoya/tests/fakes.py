# -*- coding: utf-8 -*-
"""Local stand-ins for the outside services, for tests only:
   * a Wikidata Query Service that answers the svoya_wikidata queries with canned SPARQL JSON
     (including deliberately bad rows: two capitals, Q-id labels, Latin-only labels, titles that give the answer away);
   * the db.chgk.info random XML endpoint (`/xml/random/...`) with «Своя игра» themes in the database's format,
     including themes that must be skipped (pictures, only four questions);
   * make_siq(): small SIGame packages (.siq, versions 4 and 5) with text, media, cat, auction, no-risk and a final.
"""
import json, threading, urllib.parse, zipfile, io
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

E = "http://www.wikidata.org/entity/"
XI = "http://www.w3.org/2001/XMLSchema#integer"


def ent(q): return {"type": "uri", "value": E + q}
def lit(s, lang="ru"): return {"type": "literal", "xml:lang": lang, "value": s}


# English labels (rdfs:label @en) of the canned items; a few are missing on purpose (no English label -> the fact is
# not used in the English themes), Q9997 has a Cyrillic «English» label (rejected)
EN = {
    "Q142": "France", "Q183": "Germany", "Q38": "Italy", "Q29": "Spain", "Q36": "Poland", "Q211": "Latvia", "Q17": "Japan",
    "Q148": "China", "Q668": "India", "Q869": "Thailand", "Q79": "Egypt", "Q114": "Kenya", "Q1028": "Morocco", "Q16": "Canada",
    "Q96": "Mexico", "Q419": "Peru", "Q414": "Argentina", "Q408": "Australia", "Q27": "Ireland", "Q20": "Norway", "Q34": "Sweden",
    "Q33": "Finland", "Q35": "Denmark", "Q41": "Greece", "Q43": "Turkey", "Q155": "Brazil", "Q298": "Chile", "Q739": "Colombia",
    "Q664": "New Zealand", "Q252": "Indonesia", "Q258": "South Africa", "Q9997": "Фуландия", "Q32": "Luxembourg",
    "Q90": "Paris", "Q64": "Berlin", "Q220": "Rome", "Q2807": "Madrid", "Q270": "Warsaw", "Q1773": "Riga", "Q1490": "Tokyo",
    "Q956": "Beijing", "Q987": "New Delhi", "Q1861": "Bangkok", "Q85": "Cairo", "Q3870": "Nairobi", "Q3551": "Rabat",
    "Q1930": "Ottawa", "Q1489": "Mexico City", "Q2868": "Lima", "Q1486": "Buenos Aires", "Q3114": "Canberra", "Q1761": "Dublin",
    "Q585": "Oslo", "Q1754": "Stockholm", "Q1757": "Helsinki", "Q1748": "Copenhagen", "Q1524": "Athens", "Q3640": "Ankara",
    "Q2844": "Brasília", "Q2887": "Santiago", "Q2841": "Bogotá", "Q23661": "Wellington", "Q3630": "Jakarta", "Q3926": "Pretoria",
    "Q5465": "Cape Town", "Q1842": "Luxembourg",
    "Q1": "War and Peace", "Q2": "Crime and Punishment", "Q3": "The Master and Margarita", "Q4": "Don Quixote", "Q5": "Hamlet",
    "Q6": "Fathers and Sons", "Q7": "Nineteen Eighty-Four", "Q9": "And Quiet Flows the Don", "Q10": "Dead Souls",
    "Q11": "Eugene Onegin", "Q12": "Oblomov", "Q13": "The Twelve Chairs",
    "Q7243": "Leo Tolstoy", "Q991": "Fyodor Dostoevsky", "Q835": "Mikhail Bulgakov", "Q5682": "Miguel de Cervantes",
    "Q692": "William Shakespeare", "Q42831": "Ivan Turgenev", "Q3335": "George Orwell", "Q42398": "Mikhail Sholokhov",
    "Q43718": "Nikolai Gogol", "Q7200": "Alexander Pushkin", "Q189526": "Ivan Goncharov", "Q190379": "Ilf", "Q207036": "Petrov",
    "Q47703": "The Godfather", "Q44578": "Titanic", "Q83495": "The Matrix", "Q184843": "Blade Runner", "Q25188": "Inception",
    "Q103474": "2001: A Space Odyssey", "Q4176": "Solaris", "Q207482": "The Diamond Arm", "Q132689": "Casablanca",
    "Q162255": "Avatar", "Q190050": "Spirited Away",
    "Q56094": "Francis Ford Coppola", "Q42574": "James Cameron", "Q9545711": "Lana Wachowski", "Q56005": "Ridley Scott",
    "Q25191": "Christopher Nolan", "Q2001": "Stanley Kubrick", "Q853": "Andrei Tarkovsky", "Q312603": "Eldar Ryazanov",
    "Q319093": "Leonid Gaidai", "Q51492": "Michael Curtiz", "Q55400": "Hayao Miyazaki",
    "Q556": "hydrogen", "Q560": "helium", "Q568": "lithium", "Q623": "carbon", "Q627": "nitrogen", "Q629": "oxygen", "Q650": "fluorine",
    "Q658": "sodium", "Q663": "aluminium", "Q670": "silicon", "Q677": "iron", "Q731": "copper", "Q758": "zinc", "Q1090": "silver",
    "Q897": "gold", "Q925": "mercury", "Q708": "lead", "Q1098": "uranium", "Q1103": "tin", "Q682": "phosphorus",
    "Q150": "French", "Q188": "German", "Q652": "Italian", "Q1321": "Spanish", "Q809": "Polish", "Q9078": "Latvian",
    "Q5287": "Japanese", "Q256": "Turkish", "Q9129": "Greek", "Q9027": "Swedish", "Q5146": "Portuguese", "Q1412": "Finnish",
    "Q8146": "Japanese yen", "Q39099": "renminbi", "Q80524": "Indian rupee", "Q123213": "złoty", "Q122922": "Swedish krona",
    "Q1104069": "Canadian dollar", "Q4730": "Mexican peso", "Q173117": "Brazilian real", "Q172872": "Turkish lira",
    "Q177882": "baht", "Q199462": "Egyptian pound",
    "Q200": "Eugene Onegin", "Q201": "Carmen", "Q202": "Aida", "Q203": "La traviata", "Q204": "The Magic Flute",
    "Q205": "Boris Godunov", "Q206": "Prince Igor", "Q207": "The Barber of Seville", "Q208": "Madama Butterfly",
    "Q209": "Ruslan and Lyudmila",
    "Q7315": "Pyotr Ilyich Tchaikovsky", "Q1676": "Georges Bizet", "Q7317": "Giuseppe Verdi", "Q254": "Wolfgang Amadeus Mozart",
    "Q132682": "Modest Mussorgsky", "Q81111": "Alexander Borodin", "Q9726": "Gioachino Rossini", "Q7311": "Giacomo Puccini",
    "Q150651": "Mikhail Glinka",
    "Q12418": "Mona Lisa", "Q45585": "The Starry Night", "Q471379": "The Scream", "Q151047": "The Birth of Venus",
    "Q219831": "The Night Watch", "Q185372": "Girl with a Pearl Earring", "Q1063": "Black Square", "Q1064": "Morning in a Pine Forest",
    "Q1065": "The Ninth Wave", "Q1066": "The Persistence of Memory", "Q1067": "Self-Portrait",
    "Q762": "Leonardo da Vinci", "Q5582": "Vincent van Gogh", "Q41406": "Edvard Munch", "Q5669": "Sandro Botticelli",
    "Q5598": "Rembrandt", "Q41264": "Johannes Vermeer", "Q130777": "Kazimir Malevich", "Q326767": "Ivan Shishkin",
    "Q186178": "Ivan Aivazovsky", "Q5577": "Salvador Dalí",
    "Q130736": "Kangchenjunga", "Q583": "Mont Blanc", "Q3375": "Zugspitze", "Q216": "Teide", "Q39231": "Mount Fuji",
    "Q855": "Mount Kosciuszko", "Q856": "Mount Logan", "Q37581": "Mount Olympus", "Q2033": "Mount Kenya", "Q41472": "Aconcagua",
    "Q12": "Mount Ararat", "Q513": "Mount Everest", "Q43512": "K2", "Q7296": "Mount Elbrus", "Q1374": "Matterhorn",
    "Q5451": "Himalayas", "Q5463": "Karakoram", "Q1286": "Alps", "Q5788": "Caucasus Mountains", "Q5456": "Andes",
    "Q4": "Japanese Alps", "Q6": "Altai Mountains",
}
def num(n): return {"type": "literal", "datatype": XI, "value": str(n)}


def rows(data, extra=None):
    out = []
    for r in data:
        b = {"item": ent(r[0]), "itemLabel": lit(r[1]), "value": ent(r[2]), "valueLabel": lit(r[3]), "sl": num(r[4])}
        if r[0] in EN:
            b["itemLabelEn"] = lit(EN[r[0]], "en")
        if r[2] in EN:
            b["valueLabelEn"] = lit(EN[r[2]], "en")
        if extra:
            for k, i in extra.items():
                if len(r) > i and r[i] is not None:
                    b[k] = num(r[i])
        out.append(b)
    return out


CAPITALS = [
    ("Q142", "Франция", "Q90", "Париж", 300), ("Q183", "Германия", "Q64", "Берлин", 299), ("Q38", "Италия", "Q220", "Рим", 298),
    ("Q29", "Испания", "Q2807", "Мадрид", 297), ("Q36", "Польша", "Q270", "Варшава", 296), ("Q211", "Латвия", "Q1773", "Рига", 250),
    ("Q17", "Япония", "Q1490", "Токио", 295), ("Q148", "Китай", "Q956", "Пекин", 294), ("Q668", "Индия", "Q987", "Нью-Дели", 293),
    ("Q869", "Таиланд", "Q1861", "Бангкок", 240), ("Q79", "Египет", "Q85", "Каир", 292), ("Q114", "Кения", "Q3870", "Найроби", 230),
    ("Q1028", "Марокко", "Q3551", "Рабат", 220), ("Q16", "Канада", "Q1930", "Оттава", 291), ("Q96", "Мексика", "Q1489", "Мехико", 270),
    ("Q419", "Перу", "Q2868", "Лима", 240), ("Q414", "Аргентина", "Q1486", "Буэнос-Айрес", 260), ("Q408", "Австралия", "Q3114", "Канберра", 290),
    ("Q27", "Ирландия", "Q1761", "Дублин", 255), ("Q20", "Норвегия", "Q585", "Осло", 254), ("Q34", "Швеция", "Q1754", "Стокгольм", 253),
    ("Q33", "Финляндия", "Q1757", "Хельсинки", 252), ("Q35", "Дания", "Q1748", "Копенгаген", 251), ("Q41", "Греция", "Q1524", "Афины", 249),
    ("Q43", "Турция", "Q3640", "Анкара", 248), ("Q155", "Бразилия", "Q2844", "Бразилиа", 247), ("Q298", "Чили", "Q2887", "Сантьяго", 210),
    ("Q739", "Колумбия", "Q2841", "Богота", 209), ("Q664", "Новая Зеландия", "Q23661", "Веллингтон", 208), ("Q252", "Индонезия", "Q3630", "Джакарта", 207),
    # ambiguous: two capitals -> rejected
    ("Q258", "ЮАР", "Q3926", "Претория", 250), ("Q258", "ЮАР", "Q5465", "Кейптаун", 250),
    # Q-id label / Latin-only label -> rejected
    ("Q9999", "Q9999", "Q9998", "Столица", 10), ("Q9997", "Fooland", "Q9996", "Фу", 10),
    # the question gives the answer away -> rejected ("Город Люксембург — столица этой страны")
    ("Q32", "Люксембург", "Q1842", "Люксембург", 200),
]
AUTHORS = [
    ("Q1", "Война и мир", "Q7243", "Лев Толстой", 150), ("Q2", "Преступление и наказание", "Q991", "Фёдор Достоевский", 140),
    ("Q3", "Мастер и Маргарита", "Q835", "Михаил Булгаков", 120), ("Q4", "Дон Кихот", "Q5682", "Мигель де Сервантес", 160),
    ("Q5", "Гамлет", "Q692", "Уильям Шекспир", 170), ("Q6", "Отцы и дети", "Q42831", "Иван Тургенев", 80),
    ("Q7", "1984", "Q3335", "Джордж Оруэлл", 130), ("Q9", "Тихий Дон", "Q42398", "Михаил Шолохов", 70),
    ("Q10", "Мёртвые души", "Q43718", "Николай Гоголь", 90), ("Q11", "Евгений Онегин", "Q7200", "Александр Пушкин", 95),
    ("Q12", "Обломов", "Q189526", "Иван Гончаров", 60),
    ("Q13", "Двенадцать стульев", "Q190379", "Илья Ильф", 60), ("Q13", "Двенадцать стульев", "Q207036", "Евгений Петров", 60),
]
FILMS = [  # item, label, director, director label, sl, year
    ("Q47703", "Крёстный отец", "Q56094", "Фрэнсис Форд Коппола", 150, 1972), ("Q44578", "Титаник", "Q42574", "Джеймс Кэмерон", 160, 1997),
    ("Q83495", "Матрица", "Q9545711", "Лана Вачовски", 140, 1999), ("Q184843", "Бегущий по лезвию", "Q56005", "Ридли Скотт", 120, 1982),
    ("Q25188", "Начало", "Q25191", "Кристофер Нолан", 130, 2010), ("Q103474", "Космическая одиссея 2001 года", "Q2001", "Стэнли Кубрик", 125, 1968),
    ("Q4176", "Солярис", "Q853", "Андрей Тарковский", 90, 1972), ("Q186341", "Ирония судьбы, или С лёгким паром!", "Q312603", "Эльдар Рязанов", 70, 1975),
    ("Q207482", "Бриллиантовая рука", "Q319093", "Леонид Гайдай", 65, 1969), ("Q132689", "Касабланка", "Q51492", "Майкл Кертис", 110, 1942),
    ("Q162255", "Аватар", "Q42574", "Джеймс Кэмерон", 150, 2009), ("Q190050", "Унесённые призраками", "Q55400", "Хаяо Миядзаки", 120, 2001),
]
ELEMENTS = [  # item, label, symbol, number, sl
    ("Q556", "Водород", "H", 1, 200), ("Q560", "Гелий", "He", 2, 190), ("Q568", "Литий", "Li", 3, 180), ("Q623", "Углерод", "C", 6, 200),
    ("Q627", "Азот", "N", 7, 190), ("Q629", "Кислород", "O", 8, 200), ("Q650", "Фтор", "F", 9, 170), ("Q658", "Натрий", "Na", 11, 180),
    ("Q663", "Алюминий", "Al", 13, 180), ("Q670", "Кремний", "Si", 14, 175), ("Q677", "Железо", "Fe", 26, 200), ("Q731", "Медь", "Cu", 29, 190),
    ("Q758", "Цинк", "Zn", 30, 170), ("Q1090", "Серебро", "Ag", 47, 190), ("Q897", "Золото", "Au", 79, 200), ("Q925", "Ртуть", "Hg", 80, 180),
    ("Q708", "Свинец", "Pb", 82, 170), ("Q1098", "Уран", "U", 92, 170), ("Q1103", "Олово", "Sn", 50, 160), ("Q682", "Фосфор", "P", 15, 165),
    ("Q99999", "Q99999", "Xx", 99, 1),
]
LANGS = [
    ("Q142", "Франция", "Q150", "французский язык", 300), ("Q183", "Германия", "Q188", "немецкий язык", 299), ("Q38", "Италия", "Q652", "итальянский язык", 298),
    ("Q29", "Испания", "Q1321", "испанский язык", 297), ("Q36", "Польша", "Q809", "польский язык", 296), ("Q211", "Латвия", "Q9078", "латышский язык", 250),
    ("Q17", "Япония", "Q5287", "японский язык", 295), ("Q43", "Турция", "Q256", "турецкий язык", 248), ("Q41", "Греция", "Q9129", "греческий язык", 249),
    ("Q34", "Швеция", "Q9027", "шведский язык", 253), ("Q155", "Бразилия", "Q5146", "португальский язык", 247),
    ("Q33", "Финляндия", "Q1412", "финский язык", 252), ("Q33", "Финляндия", "Q9027", "шведский язык", 252),
]
CURRENCIES = [
    ("Q17", "Япония", "Q8146", "японская иена", 295), ("Q148", "Китай", "Q39099", "юань", 294), ("Q668", "Индия", "Q80524", "индийская рупия", 293),
    ("Q36", "Польша", "Q123213", "польский злотый", 296), ("Q34", "Швеция", "Q122922", "шведская крона", 253), ("Q16", "Канада", "Q1104069", "канадский доллар", 291),
    ("Q96", "Мексика", "Q4730", "мексиканское песо", 270), ("Q155", "Бразилия", "Q173117", "бразильский реал", 247), ("Q43", "Турция", "Q172872", "турецкая лира", 248),
    ("Q869", "Таиланд", "Q177882", "тайский бат", 240), ("Q79", "Египет", "Q199462", "египетский фунт", 292),
]
OPERAS = [
    ("Q200", "Евгений Онегин", "Q7315", "Пётр Чайковский", 60), ("Q201", "Кармен", "Q1676", "Жорж Бизе", 80), ("Q202", "Аида", "Q7317", "Джузеппе Верди", 75),
    ("Q203", "Травиата", "Q7317", "Джузеппе Верди", 70), ("Q204", "Волшебная флейта", "Q254", "Вольфганг Амадей Моцарт", 78),
    ("Q205", "Борис Годунов", "Q132682", "Модест Мусоргский", 50), ("Q206", "Князь Игорь", "Q81111", "Александр Бородин", 45),
    ("Q207", "Севильский цирюльник", "Q9726", "Джоаккино Россини", 65), ("Q208", "Мадам Баттерфляй", "Q7311", "Джакомо Пуччини", 62),
    ("Q209", "Руслан и Людмила", "Q150651", "Михаил Глинка", 40),
]
PAINTINGS = [
    ("Q12418", "Мона Лиза", "Q762", "Леонардо да Винчи", 150), ("Q45585", "Звёздная ночь", "Q5582", "Винсент Ван Гог", 120),
    ("Q471379", "Крик", "Q41406", "Эдвард Мунк", 110), ("Q151047", "Рождение Венеры", "Q5669", "Сандро Боттичелли", 100),
    ("Q219831", "Ночной дозор", "Q5598", "Рембрандт", 95), ("Q185372", "Девушка с жемчужной серёжкой", "Q41264", "Ян Вермеер", 90),
    ("Q1063", "Чёрный квадрат", "Q130777", "Казимир Малевич", 70), ("Q1064", "Утро в сосновом лесу", "Q326767", "Иван Шишкин", 45),
    ("Q1065", "Девятый вал", "Q186178", "Иван Айвазовский", 40), ("Q1066", "Постоянство памяти", "Q5577", "Сальвадор Дали", 85),
    ("Q1067", "Автопортрет Ван Гога", "Q5582", "Винсент Ван Гог", 60),
]
HIGHPOINTS = [
    ("Q668", "Индия", "Q130736", "Канченджанга", 293), ("Q142", "Франция", "Q583", "Монблан", 300), ("Q183", "Германия", "Q3375", "Цугшпитце", 299),
    ("Q29", "Испания", "Q216", "Тейде", 297), ("Q17", "Япония", "Q39231", "Фудзияма", 295), ("Q408", "Австралия", "Q855", "Косцюшко", 290),
    ("Q16", "Канада", "Q856", "Логан", 291), ("Q41", "Греция", "Q37581", "Олимп", 249), ("Q114", "Кения", "Q2033", "Гора Кения", 230),
    ("Q414", "Аргентина", "Q41472", "Аконкагуа", 260), ("Q43", "Турция", "Q12", "Арарат", 248),
]
PEAKS = [  # item, label, range, range label, sl, elev
    ("Q513", "Эверест", "Q5451", "Гималаи", 200, 8849), ("Q43512", "Чогори", "Q5463", "Каракорум", 120, 8611),
    ("Q583", "Монблан", "Q1286", "Альпы", 150, 4806), ("Q7296", "Эльбрус", "Q5788", "Кавказ", 140, 5642),
    ("Q41472", "Аконкагуа", "Q5456", "Анды", 120, 6961), ("Q130736", "Канченджанга", "Q5451", "Гималаи", 100, 8586),
    ("Q1374", "Маттерхорн", "Q1286", "Альпы", 110, 4478), ("Q3375", "Цугшпитце", "Q1286", "Альпы", 80, 2962),
    ("Q39231", "Фудзияма", "Q4", "Японские Альпы", 150, 3776), ("Q5", "Белуха", "Q6", "Алтай", 50, 4506),
]


def answer_sparql(q):
    import re
    q = re.sub(r"wdt:P576\b", "", q)          # «dissolved» filter appears in several queries
    if "wdt:P36" in q:
        return rows(CAPITALS)
    if "wdt:P50" in q:
        return rows(AUTHORS)
    if "wdt:P57" in q:
        return rows(FILMS, {"year": 5})
    if "wdt:P246" in q:
        out = []
        for r in ELEMENTS:
            out.append({"item": ent(r[0]), "itemLabel": lit(r[1]), "symbol": {"type": "literal", "value": r[2]}, "num": num(r[3]), "sl": num(r[4])})
            if r[0] in EN:
                out[-1]["itemLabelEn"] = lit(EN[r[0]], "en")
        return out
    if "wdt:P37" in q:
        return rows(LANGS)
    if "wdt:P38" in q:
        return rows(CURRENCIES)
    if "wdt:P86" in q:
        return rows(OPERAS)
    if "wdt:P170" in q:
        return rows(PAINTINGS)
    if "wdt:P610" in q:
        return rows(HIGHPOINTS)
    if "wdt:P2044" in q:
        return rows(PEAKS, {"elev": 5})
    return []


# ------------------------------------------------------------------ db.chgk.info
def chgk_theme(qid, title, qs, ans, comments=None, tour="svoy24", authors="Иван Иванов"):
    q = title + ".\n" + "\n".join("   %d. %s" % (i + 1, t) for i, t in enumerate(qs))
    a = "\n".join("   %d. %s" % (i + 1, t) for i, t in enumerate(ans))
    c = "\n".join("   %d. %s" % (i + 1, t) for i, t in enumerate(comments)) if comments else ""
    return ("<question><tourFileName>%s</tourFileName><tournamentTitle>Тестовый турнир по своей игре</tournamentTitle>"
            "<QuestionId>%s</QuestionId><Type>Я</Type><Question>%s</Question><Answer>%s</Answer><Comments>%s</Comments>"
            "<Authors>%s</Authors></question>") % (tour, qid, esc(q), esc(a), esc(c), esc(authors))


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


CHGK_THEMES = [
    chgk_theme("9001", "Реки", ["Самая длинная река Европы.", "Река, на которой стоит Париж.", "Она течёт через Лондон.",
                                 "Река-граница между США и Мексикой.", "Самая полноводная река мира."],
               ["Волга", "Сена", "Темза", "Рио-Гранде", "Амазонка"], ["", "", "", "", "Пятая часть всего речного стока планеты."]),
    chgk_theme("9002", "Музыканты", ["Автор «Лунной сонаты».", "Автор «Времён года» (Италия).", "Композитор «Болеро».",
                                      "Автор оперы «Кармен».", "Автор «Полёта шмеля»."],
               ["Бетховен", "Вивальди", "Равель", "Бизе", "Римский-Корсаков"]),
    chgk_theme("9003", "Числа", ["Сколько дней в неделе?", "Сколько планет в Солнечной системе?", "Сколько струн у скрипки?",
                                  "Сколько клеток в судоку?", "Сколько клавиш у фортепиано?"],
               ["7", "8", "4", "81", "88"]),
    chgk_theme("9004", "Картинки", ["(pic: 20240101.jpg) Кто на фото?", "2", "3", "4", "5"], ["а", "б", "в", "г", "д"]),
    chgk_theme("9005", "Неполная тема", ["Один.", "Два.", "Три.", "Четыре."], ["1", "2", "3", "4"]),
    chgk_theme("9006", "Острова", ["Самый большой остров.", "Остров лемуров.", "Остров моаи.", "Остров Наполеона.", "Крупнейший остров России."],
               ["Гренландия", "Мадагаскар", "Пасхи", "Святой Елены", "Сахалин"]),
    chgk_theme("9007", "Птицы", ["Птица мира.", "Не летает, плавает.", "Подкидывает яйца.", "Самая быстрая.", "Самая маленькая."],
               ["Голубь", "Пингвин", "Кукушка", "Сапсан", "Колибри"]),
    chgk_theme("9008", "Цвета", ["Синий плюс жёлтый.", "Цветов в радуге.", "«Где» в считалке.", "Цвет апельсина.", "Индиго — от страны."],
               ["Зелёный", "Семь", "Голубой", "Оранжевый", "Индия"]),
    chgk_theme("9009", "Космос", ["Первый в космосе.", "Ближняя к Солнцу.", "Самая большая планета.", "Первый на Луне.", "Подруга Белки."],
               ["Гагарин", "Меркурий", "Юпитер", "Армстронг", "Стрелка"]),
]


def chgk_xml(start=0):
    items = CHGK_THEMES[start:] + CHGK_THEMES[:start]
    return '<?xml version="1.0" encoding="UTF-8"?>\n<search>' + "".join(items) + "</search>"


class Handler(BaseHTTPRequestHandler):
    calls = []

    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype):
        raw = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        Handler.calls.append(self.path)
        if self.path.startswith("/xml/random/"):
            self._send(200, chgk_xml(len(Handler.calls) % 3), "application/xml; charset=utf-8")
            return
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("query", [""])[0]
        self._send(200, json.dumps({"results": {"bindings": answer_sparql(q)}}), "application/sparql-results+json")

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n).decode("utf-8")
        Handler.calls.append("POST " + self.path)
        q = urllib.parse.parse_qs(body).get("query", [""])[0]
        self._send(200, json.dumps({"results": {"bindings": answer_sparql(q)}}), "application/sparql-results+json")


def start(port=0):
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d" % srv.server_address[1]


# ------------------------------------------------------------------ SIGame packages
V5NS = "https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd"


def _q5(price, text, answers, qtype=None, media=False, theme=None, comment=None, cost=None):
    t = ' type="%s"' % qtype if qtype else ""
    items = '<item>%s</item>' % esc(text) if text else ""
    if media:
        items += '<item type="image" isRef="True">pic.png</item>'
    params = '<param name="question" type="content">%s</param>' % items
    if theme:
        params += '<param name="theme">%s</param>' % esc(theme)
    if cost:
        params += '<param name="price" type="numberSet"><numberSet minimum="%d" maximum="%d" step="0" /></param>' % (cost, cost)
    info = '<info><comments>%s</comments></info>' % esc(comment) if comment else ""
    right = "".join("<answer>%s</answer>" % esc(a) for a in answers)
    return '<question price="%d"%s>%s<params>%s</params><right>%s</right></question>' % (price, t, info, params, right)


def siq_v5():
    th1 = "".join([
        _q5(100, "Столица Франции.", ["Париж"]),
        _q5(200, "Столица Италии.", ["Рим"], comment="Вечный город."),
        _q5(300, "Кто на картинке?", ["Эйнштейн"], media=True),
        _q5(400, "Столица Японии.", ["Токио"], qtype="secret", theme="Котики", cost=250),
        _q5(500, "Столица Перу.", ["Лима"], qtype="stake"),
    ])
    th2 = "".join([
        _q5(100, "Сколько лап у кошки?", ["Четыре", "4"]),
        _q5(200, "Кошачий детёныш.", ["Котёнок"]),
        _q5(300, "Большая полосатая кошка.", ["Тигр"], qtype="noRisk"),
        _q5(400, "Подарок!", [""], qtype="secretNoQuestion"),
        _q5(500, "Кошка без шерсти.", ["Сфинкс"]),
    ])
    r2 = "".join([_q5(200, "Самая длинная река Европы.", ["Волга"]), _q5(400, "Самое глубокое озеро.", ["Байкал"])])
    fin = _q5(0, "Самый большой океан.", ["Тихий", "Тихий океан"])
    xml = ('<?xml version="1.0" encoding="utf-8"?>'
           '<package name="Тестовый пакет пять" version="5" id="t5" date="01.12.2026" difficulty="5" xmlns="%s">'
           '<info><authors><author>Тест Тестов</author></authors></info><rounds>'
           '<round name="Разминка"><themes><theme name="Столицы"><questions>%s</questions></theme>'
           '<theme name="Кошки"><questions>%s</questions></theme></themes></round>'
           '<round name="Вода"><themes><theme name="Реки и озёра"><questions>%s</questions></theme></themes></round>'
           '<round name="Финал" type="final"><themes><theme name="Океаны"><questions>%s</questions></theme></themes></round>'
           '</rounds></package>') % (V5NS, th1, th2, r2, fin)
    return xml


def siq_v5_en():
    """an English package (the English game offers only packages without Cyrillic)"""
    th1 = "".join([
        _q5(100, "The capital of France.", ["Paris"]),
        _q5(200, "The capital of Italy.", ["Rome"], comment="The Eternal City."),
        _q5(300, "The capital of Japan.", ["Tokyo"], qtype="secret", theme="Kittens", cost=250),
        _q5(400, "The capital of Peru.", ["Lima"], qtype="stake"),
        _q5(500, "The capital of Canada.", ["Ottawa"]),
    ])
    th2 = "".join([
        _q5(100, "How many legs does a cat have?", ["Four", "4"]),
        _q5(200, "A baby cat.", ["Kitten"]),
        _q5(300, "A big striped cat.", ["Tiger"], qtype="noRisk"),
        _q5(400, "The cat breed with no tail from the Isle of Man.", ["Manx"]),
        _q5(500, "A hairless cat breed.", ["Sphynx"]),
    ])
    fin = _q5(0, "The largest ocean.", ["Pacific", "Pacific Ocean"])
    return ('<?xml version="1.0" encoding="utf-8"?>'
            '<package name="English test pack" version="5" id="e5" date="01.12.2026" difficulty="5" xmlns="%s">'
            '<info><authors><author>Test Author</author></authors></info><rounds>'
            '<round name="Warm-up"><themes><theme name="Capitals"><questions>%s</questions></theme>'
            '<theme name="Cats"><questions>%s</questions></theme></themes></round>'
            '<round name="Final" type="final"><themes><theme name="Oceans"><questions>%s</questions></theme></themes></round>'
            '</rounds></package>') % (V5NS, th1, th2, fin)


def siq_v4():
    def q(price, atoms, answers, typ=None):
        t = ""
        if typ:
            t = '<type name="%s">%s</type>' % (typ[0], "".join('<param name="%s">%s</param>' % kv for kv in typ[1]))
        sc = "".join('<atom%s>%s</atom>' % ((' type="%s"' % a[0]) if a[0] else "", esc(a[1])) for a in atoms)
        return '<question price="%d">%s<scenario>%s</scenario><right>%s</right></question>' % (
            price, t, sc, "".join("<answer>%s</answer>" % esc(x) for x in answers))
    qs = "".join([
        q(100, [("", "Самая высокая гора мира.")], ["Эверест", "Джомолунгма"]),
        q(200, [("", "Самый большой остров."), ("marker", ""), ("image", "@ans.jpg")], ["Гренландия"]),
        q(300, [("voice", "@song.mp3")], ["Песня"]),
        q(400, [("", "Пустыня в Африке.")], ["Сахара"], typ=("cat", [("theme", "Пески"), ("cost", "400")])),
        q(500, [("say", "Внимание, аукцион!"), ("", "Самый глубокий жёлоб.")], ["Марианская впадина"], typ=("auction", [])),
    ])
    return ('<?xml version="1.0" encoding="utf-8"?>'
            '<package name="Старый пакет" version="4" id="t4" xmlns="http://vladimirkhil.com/ygpackage3.0.xsd">'
            '<rounds><round name="1-й раунд"><themes><theme name="География"><questions>%s</questions></theme></themes></round></rounds></package>') % qs


def make_siq(path, xml, media=True, encode_name=False):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("content.xml" if not encode_name else urllib.parse.quote("content.xml"), xml.encode("utf-8"))
        if media:
            z.writestr("Images/pic.png", b"\x89PNG fake")
            z.writestr(urllib.parse.quote("Images/Снимок.png"), b"\x89PNG fake")
