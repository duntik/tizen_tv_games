"""Content pack «kadr_films» for the TV game «Кадр» (guess the film by a frame).

Films, series and cartoons with Russian and English titles and several text-free frames (backdrops) from TMDB,
The Movie Database (https://www.themoviedb.org). This product uses the TMDB API but is not endorsed
or certified by TMDB.

NEEDS THE OWNER'S OWN FREE TMDB KEY. It is never stored in the game or in git. Put it on the home server:

    packs/kadr_config.json   (next to this file; see kadr_config.example.json)
        {"api_key": "<v3 API key, 32 hex characters>"}
     or {"read_token": "<v4 API Read Access Token, starts with eyJ>"}
or set the environment variable TMDB_API_KEY (or TMDB_READ_TOKEN) for the hub process.

Then ask the hub to build:  curl -X POST http://<hub>:8787/packs/kadr_films/rebuild
(or press «Проверить» on the game's «Как подключить кадры» screen). The first build takes ~13 minutes
(the hub sends at most one request per second to a host); daily rebuilds are short and reuse the frames
already found, filling in what the first build did not reach.

Pack shape (version 1), the same as the game's bundled set:
    {"version": 1, "source": "tmdb", "built": "2026-12-22", "img_base": "https://image.tmdb.org/t/p/",
     "attribution": "...", "items": [{"id": "m12345", "k": "movie"|"tv", "t": "Русское название",
     "o": "Original title", "alt": ["accepted", "answers"], "y": 1975, "v": 1234 (TMDB vote count = fame),
     "cats": ["soviet", ...], "img": ["/file_path.jpg", ...], "d": "plot line (curated films only)",
     "ix": 20444 (day the frames were fetched),
     "te": "English title" (TMDB en-US; the English game uses only items that have it), "ae": [accepted answers],
     "de": "English plot line" (curated English films; else the first sentence of the en-US overview when it
     names no word of the title)}], "stats": {...}}
An item has a Russian title `t`, an English title `te`, or both (`t` is "" for films with no Russian title, e.g.
British films found only through the English lists); the Russian game skips items without `t`.
The TV builds image URLs as img_base + "w1280" (or "w780") + path and loads them straight from TMDB's CDN.
"""
import json
import os
import re
import time

NAME = "kadr_films"
TTL_HOURS = 24
DESCRIPTION = "Кадр / Frame: фильмы, сериалы и мультфильмы с кадрами из TMDB, по-русски и по-английски (нужен свой ключ TMDB)"
MAX_PROBLEMS = 25

CATS = ("soviet", "cartoons", "hollywood", "british", "series", "kids", "russian", "newyear")
ATTRIBUTION = "This product uses the TMDB API but is not endorsed or certified by TMDB."
HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_API = "https://api.themoviedb.org/3"
DEFAULT_IMG = "https://image.tmdb.org/t/p/"

# Popularity lists. Fame = vote count (TMDB "popularity" is this week's trend, not fame).
# Family filters: no horror; Hollywood/kids/New Year limited to US certification PG-13 / PG; series
# without crime, war, documentary, reality and talk shows (curated seeds below bypass these filters).
LISTS = [
    ("soviet", "movie", {"with_original_language": "ru", "primary_release_date.lte": "1991-12-31",
                         "without_genres": "27"}, 6),
    ("russian", "movie", {"with_original_language": "ru", "primary_release_date.gte": "1992-01-01",
                          "without_genres": "27,16", "vote_count.gte": "40"}, 3),
    ("cartoons", "movie", {"with_genres": "16", "without_genres": "27", "certification_country": "US",
                           "certification.lte": "PG"}, 5),
    ("cartoons", "movie", {"with_genres": "16", "with_original_language": "ru"}, 2),
    ("cartoons", "tv", {"with_genres": "16,10751"}, 2),
    ("hollywood", "movie", {"with_original_language": "en", "without_genres": "16,27",
                            "certification_country": "US", "certification.lte": "PG-13"}, 10),
    ("kids", "movie", {"with_genres": "10751", "without_genres": "27", "certification_country": "US",
                       "certification.lte": "PG"}, 4),
    ("series", "tv", {"with_original_language": "en", "without_genres": "80,10768,99,10764,10767,10763"}, 5),
    ("series", "tv", {"with_original_language": "ru", "without_genres": "80,10768,99,10764,10767,10763"}, 2),
    ("newyear", "movie", {"with_keywords": "{kw}", "without_genres": "27", "certification_country": "US",
                          "certification.lte": "PG-13"}, 3),
    ("newyear", "movie", {"with_keywords": "{kw}", "with_original_language": "ru"}, 1),
    # English game (en-US pass only matters there): films and series made in the UK
    ("british", "movie", {"with_origin_country": "GB", "without_genres": "16,27", "certification_country": "US",
                          "certification.lte": "PG-13"}, 4),
    ("british", "tv", {"with_origin_country": "GB", "without_genres": "80,10768,99,10764,10767,10763"}, 2),
]
# Every list is read twice, in ru-RU and in en-US (same order: sorted by vote count), so an item gets both
# titles from the same pages; lists of Russian-language films are read in ru-RU only.
NEWYEAR_KEYWORDS = ("christmas", "new year's eve", "new year", "santa claus")
MIN_VOTES = {"soviet": 15, "russian": 40, "cartoons": 25, "hollywood": 300, "kids": 150, "series": 150,
             "newyear": 30, "british": 100}

# --- SEEDS BEGIN (generated by tools/sync_seeds.py, do not edit by hand)
SEEDS = [
    ["Бриллиантовая рука", 1968, "movie", ["soviet"], "Скромный экономист поскользнулся в заграничном круизе — и вернулся домой с гипсом, в который контрабандисты спрятали драгоценности.", "", []],
    ["Кавказская пленница, или Новые приключения Шурика", 1967, "movie", ["soviet"], "Студент-фольклорист едет в горы записывать тосты и легенды и по наивности помогает «похитить» невесту.", "", []],
    ["Операция «Ы» и другие приключения Шурика", 1965, "movie", ["soviet"], "Три истории о студенте в очках: стройка с хулиганом, экзамен по чужому конспекту и ночная охрана склада.", "", []],
    ["Иван Васильевич меняет профессию", 1973, "movie", ["soviet"], "Инженер собрал машину времени — и грозный царь оказался в московской квартире, а управдом — на троне.", "", []],
    ["Джентльмены удачи", 1971, "movie", ["soviet"], "Добрый заведующий детским садом как две капли воды похож на опасного вора — и его отправляют к сообщникам под прикрытием.", "", []],
    ["Служебный роман", 1977, "movie", ["soviet"], "Застенчивый статистик по совету старого друга начинает ухаживать за строгой начальницей ради повышения.", "", []],
    ["Москва слезам не верит", 1979, "movie", ["soviet"], "Три подруги приезжают покорять столицу; двадцать лет спустя одна из них — директор комбината, но счастья всё нет.", "", []],
    ["Белое солнце пустыни", 1970, "movie", ["soviet"], "Красноармеец возвращается домой через пески, но по дороге ему поручают охранять гарем сбежавшего бандита.", "", []],
    ["Афоня", 1975, "movie", ["soviet"], "Весёлый, но непутёвый сантехник живёт от получки до получки, а тихая медсестра давно и безнадёжно в него влюблена.", "", []],
    ["Мимино", 1977, "movie", ["soviet"], "Грузинский вертолётчик мечтает о больших самолётах и попадает в Москву, где делит гостиничный номер с армянским шофёром.", "", []],
    ["Кин-дза-дза!", 1986, "movie", ["soviet"], "Прораб и студент нажимают кнопку странного прибора и оказываются на пустынной планете, где все приседают и говорят «ку».", "", []],
    ["Покровские ворота", 1982, "movie", ["soviet"], "В московской коммуналке уживаются бывшие супруги, новый муж, весёлый студент-племянник и певец-сосед.", "", []],
    ["Берегись автомобиля", 1966, "movie", ["soviet"], "Скромный страховой агент угоняет машины у жуликов, продаёт их, а деньги переводит детским домам.", "", []],
    ["Любовь и голуби", 1984, "movie", ["soviet"], "Деревенский мужик после травмы на работе едет на курорт к морю и там теряет голову от дамы из отдела кадров.", "", []],
    ["Девчата", 1961, "movie", ["soviet"], "Молоденькая повариха приезжает в таёжный посёлок лесорубов, и первый парень на деревне спорит, что покорит её.", "", []],
    ["Добро пожаловать, или Посторонним вход воспрещён", 1964, "movie", ["soviet", "kids"], "Мальчика выгоняют из пионерского лагеря за заплыв на другой берег, но он тайком возвращается и прячется.", "", []],
    ["Собачье сердце", 1988, "movie", ["soviet"], "Профессор пересаживает бродячему псу человеческие органы — и пёс превращается в очень неприятного гражданина.", "", []],
    ["Старик Хоттабыч", 1956, "movie", ["soviet", "kids"], "Пионер вылавливает в реке древний кувшин, а из него вылезает джинн, который рвётся исполнять желания.", "", []],
    ["Королевство кривых зеркал", 1963, "movie", ["soviet", "kids"], "Девочка попадает в страну по ту сторону стекла, где всё наоборот, и вместе со своим отражением спасает мальчика.", "", []],
    ["Приключения Буратино", 1975, "movie", ["soviet", "kids"], "Деревянный мальчик с длинным носом продаёт азбуку ради театра и ищет дверь, которую открывает золотой ключик.", "", []],
    ["Мэри Поппинс, до свидания", 1983, "movie", ["soviet", "kids"], "В дом на Вишнёвой улице прилетает с зонтиком идеальная няня и наводит порядок не только в детской.", "", []],
    ["Морозко", 1964, "movie", ["soviet", "kids", "newyear"], "Добрая падчерица в зимнем лесу встречает повелителя стужи, а заносчивый парень за грубость получает медвежью голову.", "", []],
    ["Ирония судьбы, или С лёгким паром!", 1975, "movie", ["soviet", "newyear"], "После бани с друзьями врач по ошибке улетает в другой город — и находит там такую же улицу, такой же дом и такую же квартиру.", "", []],
    ["Карнавальная ночь", 1956, "movie", ["soviet", "newyear"], "Молодёжь готовит весёлый праздничный вечер в Доме культуры, а новый директор требует вместо танцев лекцию.", "", []],
    ["Чародеи", 1982, "movie", ["soviet", "newyear"], "Сотрудники научного института волшебства готовятся к празднику, а одну из волшебниц из ревности делают ледяной.", "", []],
    ["Новогодние приключения Маши и Вити", 1975, "movie", ["soviet", "kids", "newyear"], "Двое школьников попадают в сказку, чтобы спасти Снегурочку от Кощея Бессмертного.", "", []],
    ["Ёлки", 2010, "movie", ["russian", "newyear"], "Несколько историй в разных городах связывает одна праздничная ночь и теория шести рукопожатий.", "", []],
    ["Движение вверх", 2017, "movie", ["russian"], "Баскетбольная сборная СССР готовится к Олимпиаде в Мюнхене, где сыграет легендарный финал с американцами.", "", []],
    ["Легенда №17", 2013, "movie", ["russian"], "Молодой хоккеист под началом сурового тренера становится звездой и выходит на лёд против канадских профессионалов.", "", ["Легенда 17", "Легенда номер 17"]],
    ["Холоп", 2019, "movie", ["russian"], "Избалованного сына богача перевоспитывают: он просыпается в крепостной деревне XIX века, и вокруг — сплошная постановка.", "", []],
    ["Последний богатырь", 2017, "movie", ["russian"], "Московский мошенник-«экстрасенс» попадает в сказочный мир, где живут Баба-Яга, Кощей и герои былин.", "", []],
    ["Гостья из будущего", 1984, "tv", ["soviet", "series", "kids"], "Школьник находит в подвале заброшенного дома машину времени и попадает в конец XXI века.", "", []],
    ["Семнадцать мгновений весны", 1973, "tv", ["soviet", "series"], "Советский разведчик служит в Берлине под видом штандартенфюрера в последние месяцы войны.", "", ["17 мгновений весны"]],
    ["Шерлок Холмс и доктор Ватсон", 1979, "tv", ["soviet", "series"], "Знаменитый лондонский сыщик со скрипкой и его новый сосед, военный врач, берутся за первые совместные дела.", "", []],
    ["Место встречи изменить нельзя", 1979, "tv", ["soviet", "series"], "Послевоенная Москва: опытный сыщик и вернувшийся с фронта новичок охотятся на банду «Чёрная кошка».", "", []],
    ["Д’Артаньян и три мушкетёра", 1978, "tv", ["soviet", "series"], "Юный гасконец приезжает в Париж, чтобы служить королю, и в первый же день назначает три дуэли.", "", ["Дартаньян и три мушкетера"]],
    ["Приключения Электроника", 1979, "tv", ["soviet", "series", "kids"], "Профессор создаёт робота, похожего на школьника, и тот сбегает, чтобы пожить жизнью обычного мальчика.", "", []],
    ["Ералаш", 1974, "tv", ["soviet", "series", "kids"], "Детский киножурнал: короткие смешные сценки про школу, родителей и переменки.", "", []],
    ["Интерны", 2010, "tv", ["russian", "series"], "Строгий и язвительный заведующий терапией учит жизни четверых нерадивых молодых врачей.", "", []],
    ["Папины дочки", 2007, "tv", ["russian", "series"], "Стоматолог в одиночку воспитывает пятерых очень разных дочерей, когда жена уезжает за границу.", "", []],
    ["Кухня", 2012, "tv", ["russian", "series"], "Молодой повар устраивается в дорогой московский ресторан со вспыльчивым шеф-поваром.", "", []],
    ["Воронины", 2009, "tv", ["russian", "series"], "Спортивный комментатор с женой и детьми живёт по соседству с родителями — и тишины в семье не бывает.", "", []],
    ["Счастливы вместе", 2006, "tv", ["russian", "series"], "Невезучий продавец обуви, его жена и дети — российская версия знаменитого американского ситкома.", "", []],
    ["Друзья", 1994, "tv", ["series"], "Шестеро приятелей живут по соседству в Нью-Йорке и проводят всё свободное время в одной кофейне.", "", []],
    ["Шерлок", 2010, "tv", ["series"], "Гениальный сыщик и военный врач расследуют запутанные преступления в современном Лондоне.", "", []],
    ["Очень странные дела", 2016, "tv", ["series"], "В маленьком городке пропадает мальчик, а его друзья находят в лесу девочку с необычными способностями и бритой головой.", "", []],
    ["Мандалорец", 2019, "tv", ["series"], "Немногословный охотник за головами в шлеме берётся оберегать маленькое зелёное существо с большими ушами.", "", []],
    ["Как я встретил вашу маму", 2005, "tv", ["series"], "В 2030 году отец много вечеров подряд рассказывает детям длинную историю о том, как познакомился с их матерью.", "", []],
    ["Доктор Хаус", 2004, "tv", ["series"], "Гениальный и язвительный врач с тростью разгадывает самые странные болезни.", "", []],
    ["Ну, погоди!", 1969, "tv", ["soviet", "cartoons", "kids"], "Хулиганистый волк в каждом выпуске гоняется за зайцем, но тот всегда ускользает.", "", []],
    ["Винни-Пух", 1969, "movie", ["soviet", "cartoons", "kids"], "Медвежонок с опилками в голове сочиняет шумелки и поднимается за мёдом на воздушном шарике.", "", []],
    ["Ёжик в тумане", 1975, "movie", ["soviet", "cartoons"], "Маленький зверёк идёт к медвежонку считать звёзды и теряется в густом молоке над рекой.", "", []],
    ["Трое из Простоквашино", 1978, "movie", ["soviet", "cartoons", "kids"], "Мальчик по прозвищу Дядя Фёдор уезжает в деревню с говорящим котом и псом.", "", []],
    ["Бременские музыканты", 1969, "movie", ["soviet", "cartoons", "kids"], "Трубадур, Осёл, Пёс, Кот и Петух путешествуют с песнями, а Трубадур влюбляется в принцессу.", "", []],
    ["Малыш и Карлсон", 1968, "movie", ["soviet", "cartoons", "kids"], "К одинокому мальчику прилетает упитанный человечек с пропеллером на спине.", "", []],
    ["Крокодил Гена", 1969, "movie", ["soviet", "cartoons", "kids"], "Зелёный работник зоопарка и неизвестный науке зверёк с большими ушами строят Дом дружбы.", "", []],
    ["Каникулы Бонифация", 1965, "movie", ["soviet", "cartoons", "kids"], "Цирковой лев уезжает отдыхать к бабушке в Африку, но и там не может отказать детям в представлении.", "", []],
    ["Котёнок по имени Гав", 1976, "movie", ["soviet", "cartoons", "kids"], "Маленький кот с собачьей кличкой и щенок вместе ждут грозу на чердаке и делят одну сосиску.", "", []],
    ["Умка", 1969, "movie", ["soviet", "cartoons", "kids"], "Белый медвежонок дружит с мальчиком с полярной станции, а мама поёт ему колыбельную про ковш.", "", []],
    ["Приключения кота Леопольда", 1975, "tv", ["soviet", "cartoons", "kids"], "Добрый кот на велосипеде терпит проделки двух мышей-хулиганов и призывает жить дружно.", "", ["Кот Леопольд"]],
    ["Летучий корабль", 1979, "movie", ["soviet", "cartoons", "kids"], "Простой трубочист строит волшебное судно, чтобы жениться на царевне, которую отдают за богача Полкана.", "", []],
    ["Остров сокровищ", 1988, "movie", ["soviet", "cartoons"], "Мальчик из трактира находит карту пиратского клада, а между частями пляшут и поют весёлые пираты.", "", []],
    ["Тайна третьей планеты", 1981, "movie", ["soviet", "cartoons", "kids"], "Девочка с папой-капитаном и механиком летит по космическим зоопаркам за новыми животными.", "", []],
    ["Вовка в Тридевятом царстве", 1965, "movie", ["soviet", "cartoons", "kids"], "Мальчик-лентяй попадает в книжку сказок, хочет всё получить даром и узнаёт цену фразы «И так сойдёт!».", "", []],
    ["Алёша Попович и Тугарин Змей", 2004, "movie", ["russian", "cartoons", "kids"], "Молодой богатырь с говорящим конём пытается вернуть родному Ростову золото, отданное врагу.", "", []],
    ["Маша и Медведь", 2009, "tv", ["russian", "cartoons", "kids"], "Неугомонная девочка каждый день приходит в гости к большому терпеливому соседу — и переворачивает его дом вверх дном.", "", []],
    ["Смешарики", 2004, "tv", ["russian", "cartoons", "kids"], "Круглые зверята — кролик, ёжик, лосяш и другие — живут на одном холме и решают маленькие философские задачки.", "", []],
    ["Фиксики", 2010, "tv", ["russian", "cartoons", "kids"], "Крошечные человечки живут внутри приборов и чинят их, пока люди не видят.", "", []],
    ["Король Лев", 1994, "movie", ["cartoons", "kids"], "Юный наследник саванны после гибели отца убегает из дома и вырастает в компании суриката и бородавочника.", "", []],
    ["Шрек", 2001, "movie", ["cartoons", "kids"], "Ворчливый зелёный великан идёт спасать принцессу, чтобы вернуть себе покой на родном болоте.", "", []],
    ["Холодное сердце", 2013, "movie", ["cartoons", "kids"], "Королева случайно погружает своё королевство в вечную зиму, и младшая сестра отправляется её вернуть.", "", []],
    ["Ледниковый период", 2002, "movie", ["cartoons", "kids"], "Мамонт, ленивец и саблезубый тигр несут человеческого малыша обратно к его племени.", "", []],
    ["История игрушек", 1995, "movie", ["cartoons", "kids"], "Ковбой из детской комнаты ревнует хозяина к новенькому космическому рейнджеру.", "", []],
    ["В поисках Немо", 2003, "movie", ["cartoons", "kids"], "Рыба-клоун пересекает океан, чтобы найти пропавшего сына.", "", []],
    ["Мадагаскар", 2005, "movie", ["cartoons", "kids"], "Лев, зебра, жираф и бегемотиха из нью-йоркского зоопарка оказываются на диком острове.", "", []],
    ["Тачки", 2006, "movie", ["cartoons", "kids"], "Самоуверенный гоночный автомобиль застревает в маленьком городке на старом шоссе.", "", []],
    ["Зверополис", 2016, "movie", ["cartoons", "kids"], "Крольчиха становится первой полицейской из своего вида и расследует дело вместе с хитрым лисом.", "", []],
    ["Головоломка", 2015, "movie", ["cartoons", "kids"], "Радость, Печаль, Гнев, Страх и Брезгливость управляют девочкой изнутри, пока семья переезжает в новый город.", "", []],
    ["Тайна Коко", 2017, "movie", ["cartoons", "kids"], "Мальчик мечтает стать музыкантом и в День мёртвых попадает в мир своих предков.", "", []],
    ["Как приручить дракона", 2010, "movie", ["cartoons", "kids"], "Хилый сын вождя викингов вместо того, чтобы победить крылатого врага, становится ему другом.", "", []],
    ["Рататуй", 2007, "movie", ["cartoons", "kids"], "Крыса с тонким вкусом мечтает стать поваром в парижском ресторане.", "", []],
    ["ВАЛЛ-И", 2008, "movie", ["cartoons", "kids"], "Маленький робот-уборщик веками прибирает опустевшую Землю, пока не встречает изящного робота-разведчика.", "", ["Валли"]],
    ["Вверх", 2009, "movie", ["cartoons", "kids"], "Старичок привязывает к дому тысячи воздушных шаров и улетает в Южную Америку, не заметив юного скаута на крыльце.", "", []],
    ["Гадкий я", 2010, "movie", ["cartoons", "kids"], "Суперзлодей задумывает украсть Луну и ради этого берёт к себе трёх девочек-сирот.", "", []],
    ["Моана", 2016, "movie", ["cartoons", "kids"], "Дочь вождя с тихоокеанского острова уходит в открытый океан, чтобы вернуть сердце богини, и берёт в помощники полубога.", "", []],
    ["Рапунцель: Запутанная история", 2010, "movie", ["cartoons", "kids"], "Девушка с волшебными волосами длиной в несколько метров впервые покидает башню — вместе с ловким вором.", "", []],
    ["Кунг-фу Панда", 2008, "movie", ["cartoons", "kids"], "Неуклюжий толстяк, мечтающий о боевых искусствах, неожиданно становится Воином Дракона.", "", []],
    ["Симпсоны", 1989, "tv", ["cartoons", "series"], "Жёлтая семья из Спрингфилда: отец работает на атомной станции, сын — хулиган, дочь — отличница.", "", []],
    ["Губка Боб Квадратные Штаны", 1999, "tv", ["cartoons", "series", "kids"], "Неунывающий житель подводного городка жарит крабсбургеры и ловит медуз с лучшим другом — морской звездой.", "", ["Губка Боб", "Спанч Боб"]],
    ["Гравити Фолз", 2012, "tv", ["cartoons", "series", "kids"], "Брат и сестра-близнецы проводят лето у двоюродного деда в лесном городке, полном тайн.", "", []],
    ["Щелкунчик", 1973, "movie", ["soviet", "cartoons", "kids", "newyear"], "Девочка в праздничную ночь помогает ожившей игрушке победить Мышиного короля и расколдовать принца.", "", []],
    ["Двенадцать месяцев", 1956, "movie", ["soviet", "cartoons", "kids", "newyear"], "Ради награды мачеха посылает падчерицу зимой в лес за подснежниками, а там у костра сидят все времена года.", "", []],
    ["Снежная королева", 1957, "movie", ["soviet", "cartoons", "kids", "newyear"], "Девочка отправляется в далёкий путь, чтобы спасти названого брата, в сердце которого попал осколок волшебного зеркала.", "", []],
    ["Падал прошлогодний снег", 1983, "movie", ["soviet", "cartoons", "newyear"], "Жадный и недалёкий мужичок отправляется в лес за ёлкой, и каждый раз всё идёт не так. «Маловато будет!»", "", []],
    ["Зима в Простоквашино", 1984, "movie", ["soviet", "cartoons", "kids", "newyear"], "Кот, пёс и почтальон готовятся к празднику в заснеженной деревне, а Дядя Фёдор с папой едут к ним из города.", "", []],
    ["Дед Мороз и лето", 1969, "movie", ["soviet", "cartoons", "kids", "newyear"], "Зимний волшебник узнаёт от детей про жаркое время года и очень хочет хоть разок его увидеть.", "", []],
    ["Когда зажигаются ёлки", 1950, "movie", ["soviet", "cartoons", "kids", "newyear"], "Две игрушки выпадают из саней зимнего волшебника и спешат через лес к детскому празднику.", "", []],
    ["Один дома", 1990, "movie", ["hollywood", "kids", "newyear"], "Восьмилетнего мальчика забыли, когда вся семья улетела на праздники в Париж, а к нему лезут грабители.", "", []],
    ["Назад в будущее", 1985, "movie", ["hollywood", "kids"], "Подросток на машине времени из спортивного автомобиля попадает в год, когда его родители ещё учились в школе.", "", []],
    ["Титаник", 1997, "movie", ["hollywood"], "Бедный художник и девушка из высшего общества влюбляются на борту огромного лайнера в первом и последнем рейсе.", "", []],
    ["Гарри Поттер и философский камень", 2001, "movie", ["hollywood", "kids"], "Мальчик-сирота в одиннадцать лет узнаёт, что он волшебник, и едет учиться в школу магии.", "", []],
    ["Парк Юрского периода", 1993, "movie", ["hollywood"], "Миллиардер открывает на острове аттракцион с ожившими динозаврами, но система безопасности отказывает.", "", []],
    ["Пираты Карибского моря: Проклятие Чёрной жемчужины", 2003, "movie", ["hollywood"], "Эксцентричный капитан без корабля помогает кузнецу спасти дочь губернатора от команды заколдованных головорезов.", "", []],
    ["Форрест Гамп", 1994, "movie", ["hollywood"], "Добродушный простак рассказывает на автобусной остановке историю своей невероятной жизни.", "", []],
    ["Звёздные войны", 1977, "movie", ["hollywood", "kids"], "Юный фермер с пустынной планеты получает послание от принцессы и вместе со старым рыцарем-джедаем летит её спасать.", "Star Wars", ["Звездные войны Новая надежда"]],
    ["Маска", 1994, "movie", ["hollywood"], "Застенчивый банковский клерк находит древний деревянный артефакт, который превращает его в зелёного безумного весельчака.", "", []],
    ["Аватар", 2009, "movie", ["hollywood"], "Бывший морпех в теле синего инопланетянина оказывается на чужой планете между людьми и местным племенем.", "", []],
    ["Человек-паук", 2002, "movie", ["hollywood", "kids"], "Скромного школьника кусает генетически изменённое существо — и у него появляются липкие ладони и чутьё на опасность.", "", []],
    ["Мстители", 2012, "movie", ["hollywood"], "Железный человек, Капитан Америка, Тор и Халк впервые собираются вместе, чтобы остановить бога обмана.", "", []],
    ["Хатико: Самый верный друг", 2009, "movie", ["hollywood", "kids"], "Пёс годами каждый вечер приходит на станцию встречать хозяина-профессора.", "", ["Хатико"]],
    ["Чарли и шоколадная фабрика", 2005, "movie", ["hollywood", "kids"], "Бедный мальчик находит золотой билет и попадает в сладкое царство эксцентричного кондитера.", "", []],
    ["Ночь в музее", 2006, "movie", ["hollywood", "kids"], "Новый ночной сторож обнаруживает, что после заката экспонаты оживают.", "", []],
    ["Интерстеллар", 2014, "movie", ["hollywood"], "Бывший пилот улетает через червоточину искать новый дом для человечества, оставив на Земле детей.", "", []],
    ["Приключения Паддингтона", 2014, "movie", ["hollywood", "kids"], "Воспитанный медвежонок из Перу в шляпе приезжает в Лондон и находит приют в семье Браунов.", "", ["Паддингтон"]],
    ["Гринч — похититель Рождества", 2000, "movie", ["hollywood", "kids", "newyear"], "Зелёный ворчун с горы над весёлым городком решает украсть у его жителей праздник.", "", ["Гринч"]],
    ["Эльф", 2003, "movie", ["hollywood", "kids", "newyear"], "Человек, выросший на Северном полюсе среди помощников волшебника, едет в Нью-Йорк искать настоящего отца.", "", []],
    ["Полярный экспресс", 2004, "movie", ["cartoons", "kids", "newyear"], "Мальчик, сомневающийся в чудесах, садится в ночной поезд, который мчится на Северный полюс.", "", []],
    ["Рождественская история", 2009, "movie", ["cartoons", "newyear"], "Скупого старика в сочельник посещают три духа — прошлого, настоящего и будущего.", "", []],
    ["Кошмар перед Рождеством", 1993, "movie", ["cartoons", "newyear"], "Король Хэллоуина находит дверь в весёлый зимний праздник и решает устроить его по-своему.", "", []],
    ["Клаус", 2019, "movie", ["cartoons", "kids", "newyear"], "Избалованного почтальона отправляют на далёкий северный остров, где он знакомится с отшельником, делающим игрушки.", "", []],
]
# --- SEEDS END

# --- SEEDS_EN BEGIN (generated by tools/sync_seeds.py from src/films-en.js, do not edit by hand)
SEEDS_EN = [
    ["Home Alone", 1990, "movie", ["hollywood", "kids", "newyear"], "An eight-year-old is accidentally left behind when his family flies to Paris for the holidays, and two burglars come calling.", []],
    ["Back to the Future", 1985, "movie", ["hollywood", "kids"], "A teenager is sent thirty years into the past in a DeLorean time machine and accidentally stops his parents from meeting.", []],
    ["Titanic", 1997, "movie", ["hollywood"], "A penniless artist and an upper-class young woman fall in love aboard a luxury liner on its maiden voyage.", []],
    ["Jurassic Park", 1993, "movie", ["hollywood"], "A billionaire opens an island attraction full of cloned dinosaurs, but the security systems fail during a preview tour.", []],
    ["Forrest Gump", 1994, "movie", ["hollywood"], "A kind-hearted man from Alabama tells strangers at a bus stop the story of his extraordinary life.", []],
    ["Star Wars", 1977, "movie", ["hollywood", "kids"], "A farm boy on a desert planet receives a message from a captured princess and sets off with an old knight to rescue her.", ["A New Hope", "Star Wars: A New Hope"]],
    ["The Wizard of Oz", 1939, "movie", ["hollywood", "kids"], "A Kansas girl is carried away by a tornado to a magical land and follows a yellow brick road to find her way home.", []],
    ["E.T. the Extra-Terrestrial", 1982, "movie", ["hollywood", "kids"], "A lonely boy hides a stranded alien in his house and helps it phone home.", ["E.T.", "ET"]],
    ["Raiders of the Lost Ark", 1981, "movie", ["hollywood"], "An archaeologist in a fedora races enemy agents across the world to find a legendary biblical relic.", ["Indiana Jones and the Raiders of the Lost Ark", "Indiana Jones"]],
    ["Ghostbusters", 1984, "movie", ["hollywood"], "Three sacked university scientists start a business catching spooks in New York City.", []],
    ["Jaws", 1975, "movie", ["hollywood"], "A police chief, a marine biologist and a grizzled fisherman hunt a great white shark that is terrorising a beach resort.", []],
    ["Mary Poppins", 1964, "movie", ["hollywood", "kids"], "A magical nanny arrives on the east wind to look after the two children of a stiff London banker.", []],
    ["The Sound of Music", 1965, "movie", ["hollywood"], "A high-spirited young governess teaches a widowed naval captain’s seven children to sing in 1930s Austria.", []],
    ["Pirates of the Caribbean: The Curse of the Black Pearl", 2003, "movie", ["hollywood"], "An eccentric captain without a ship helps a young swordsmith rescue the governor’s daughter from a crew of undead sailors.", []],
    ["The Avengers", 2012, "movie", ["hollywood"], "Iron Man, Captain America, Thor and the Hulk join forces for the first time to stop an invasion of Earth.", ["Avengers", "Marvel’s The Avengers"]],
    ["Spider-Man", 2002, "movie", ["hollywood", "kids"], "A shy high-school student is bitten by a genetically engineered creature and gains sticky hands and a sense for danger.", ["Spiderman"]],
    ["Avatar", 2009, "movie", ["hollywood"], "A paralysed former marine takes control of a tall blue alien body on a distant moon and is torn between humans and the local tribe.", []],
    ["Interstellar", 2014, "movie", ["hollywood"], "A former pilot leaves his children on a dying Earth to travel through a wormhole in search of a new home for humanity.", []],
    ["Charlie and the Chocolate Factory", 2005, "movie", ["hollywood", "kids"], "A poor boy finds a golden ticket and wins a tour of an eccentric confectioner’s mysterious sweet works.", []],
    ["Night at the Museum", 2006, "movie", ["hollywood", "kids"], "A new security guard discovers that the exhibits come to life after sunset.", []],
    ["How the Grinch Stole Christmas", 2000, "movie", ["hollywood", "kids", "newyear"], "A green grump living on a mountain above a cheerful town decides to take away its favourite holiday.", ["The Grinch", "Grinch"]],
    ["Elf", 2003, "movie", ["hollywood", "kids", "newyear"], "A man raised at the North Pole among Santa’s little helpers travels to New York to find his real father.", []],
    ["Matilda", 1996, "movie", ["hollywood", "kids"], "A brilliant little girl with neglectful parents discovers she can move things with her mind and stands up to a tyrannical headmistress.", []],
    ["Mrs. Doubtfire", 1993, "movie", ["hollywood", "kids"], "A divorced actor disguises himself as an elderly Scottish housekeeper to spend time with his children.", ["Mrs Doubtfire"]],
    ["The Parent Trap", 1998, "movie", ["hollywood", "kids"], "Identical twins separated as babies meet at summer camp and swap places to bring their divorced mum and dad back together.", []],
    ["Jumanji", 1995, "movie", ["hollywood", "kids"], "Two children find an old board game that unleashes jungle animals and frees a man trapped inside it for decades.", []],
    ["Honey, I Shrunk the Kids", 1989, "movie", ["hollywood", "kids"], "An inventor’s experimental ray accidentally reduces his own and the neighbours’ children to the size of ants.", []],
    ["The Princess Bride", 1987, "movie", ["hollywood", "kids"], "A grandfather reads his sick grandson a tale of a farm boy turned pirate who must rescue his true love.", []],
    ["Hook", 1991, "movie", ["hollywood", "kids"], "A grown-up workaholic lawyer returns to Neverland to rescue his children from an old enemy with a missing hand.", []],
    ["School of Rock", 2003, "movie", ["hollywood", "kids"], "A failed guitarist poses as a supply teacher at a strict private academy and turns his class into a band.", []],
    ["Home Alone 2: Lost in New York", 1992, "movie", ["hollywood", "kids", "newyear"], "A boy boards the wrong plane at the airport and ends up on his own in Manhattan, where two old enemies have escaped from jail.", ["Home Alone 2"]],
    ["It’s a Wonderful Life", 1946, "movie", ["hollywood", "newyear"], "On Christmas Eve a despairing small-town banker is shown by his guardian angel what his town would be like if he had never been born.", []],
    ["Miracle on 34th Street", 1947, "movie", ["hollywood", "newyear"], "A department-store Santa insists he is the real thing, and a New York court has to decide whether he is right.", []],
    ["Jingle All the Way", 1996, "movie", ["hollywood", "newyear"], "A workaholic father battles a postman across the city on Christmas Eve to buy the year’s must-have action figure.", []],
    ["The Santa Clause", 1994, "movie", ["hollywood", "kids", "newyear"], "A divorced dad accidentally makes Father Christmas fall off his roof and finds himself taking over the job.", []],
    ["Mamma Mia!", 2008, "movie", ["hollywood", "british"], "A bride-to-be on a Greek island secretly invites three men who might be her father to her wedding, all to ABBA songs.", ["Mamma Mia"]],
    ["Paddington", 2014, "movie", ["british", "kids"], "A polite young bear from Peru in a red hat arrives in London and is taken in by the Brown family.", []],
    ["Paddington 2", 2017, "movie", ["british", "kids"], "A small bear from Peru is wrongly jailed after a valuable pop-up book is stolen, and his family set out to clear his name.", []],
    ["Harry Potter and the Philosopher’s Stone", 2001, "movie", ["hollywood", "british", "kids"], "An orphan boy learns on his eleventh birthday that he is a wizard and is invited to a school of magic.", ["Harry Potter and the Sorcerer’s Stone", "Harry Potter"]],
    ["Mr. Bean’s Holiday", 2007, "movie", ["british", "kids"], "A bumbling Englishman wins a trip to the Riviera and causes chaos all the way across France.", ["Mr Bean’s Holiday"]],
    ["Skyfall", 2012, "movie", ["british"], "A secret agent’s loyalty to his boss is tested when MI6 comes under attack from a former operative.", []],
    ["Goldfinger", 1964, "movie", ["british"], "A British secret agent investigates a bullion-obsessed tycoon who plans to raid Fort Knox.", []],
    ["Chariots of Fire", 1981, "movie", ["british"], "Two British runners, one driven by faith and one by ambition, compete at the 1924 Paris Olympics.", []],
    ["Bend It Like Beckham", 2002, "movie", ["british"], "A teenage girl from a Sikh family in west London secretly joins a women’s football team.", []],
    ["The Railway Children", 1970, "movie", ["british", "kids"], "Three youngsters move to a cottage near a Yorkshire line after their father is mysteriously taken away.", []],
    ["Chitty Chitty Bang Bang", 1968, "movie", ["british", "kids"], "An eccentric inventor restores a racing car that can fly and float, and takes his children to a kingdom where children are banned.", []],
    ["Oliver!", 1968, "movie", ["british"], "An orphan escapes the workhouse and falls in with a gang of young pickpockets in Victorian London.", ["Oliver"]],
    ["The Italian Job", 1969, "movie", ["british"], "A charming crook plans to steal a fortune in gold from Turin with the help of a traffic jam and three Mini Coopers.", []],
    ["Wonka", 2023, "movie", ["british", "hollywood", "kids"], "A young chocolatier with big dreams arrives in a city run by a cartel of rival sweet-makers.", []],
    ["Nanny McPhee", 2005, "movie", ["british", "kids"], "A stern, magical governess arrives to tame the seven unruly children of a widowed undertaker.", []],
    ["Nativity!", 2009, "movie", ["british", "newyear"], "A primary-school teacher in Coventry falsely boasts that Hollywood is coming to see his class’s Christmas play.", ["Nativity"]],
    ["The Lion King", 1994, "movie", ["cartoons", "kids"], "A young cub prince runs away after his father is killed by a scheming uncle, then returns to take back the Pride Lands.", []],
    ["Toy Story", 1995, "movie", ["cartoons", "kids"], "A cowboy doll feels pushed aside when a space ranger action figure becomes his owner’s new favourite.", []],
    ["Finding Nemo", 2003, "movie", ["cartoons", "kids"], "A timid clownfish crosses the ocean to rescue his son, who has been taken by a diver to a dentist’s aquarium.", []],
    ["Shrek", 2001, "movie", ["cartoons", "kids"], "A grumpy green ogre agrees to rescue a princess from a dragon-guarded castle so that his swamp is left in peace.", []],
    ["Frozen", 2013, "movie", ["cartoons", "kids"], "A young queen with icy powers accidentally plunges her kingdom into eternal winter, and her sister sets out to find her.", []],
    ["The Incredibles", 2004, "movie", ["cartoons", "kids"], "A family of secret superheroes, forced into ordinary suburban life, is drawn back into action by a mysterious mission.", []],
    ["Up", 2009, "movie", ["cartoons", "kids"], "A grumpy widower ties thousands of balloons to his house and flies off to South America, with a young scout as an accidental stowaway.", []],
    ["Monsters, Inc.", 2001, "movie", ["cartoons", "kids"], "In a city powered by children’s screams, two professional scarers find a little girl who has wandered into their world.", ["Monsters Inc"]],
    ["Ratatouille", 2007, "movie", ["cartoons", "kids"], "A rat with a refined sense of taste dreams of becoming a chef in a Paris restaurant.", []],
    ["WALL·E", 2008, "movie", ["cartoons", "kids"], "A lonely trash-compacting robot left on an abandoned Earth falls for a sleek probe sent from space.", ["WALL-E", "Wall E", "Walle"]],
    ["Coco", 2017, "movie", ["cartoons", "kids"], "A boy who dreams of being a musician crosses into the Land of the Dead during a festival in Mexico.", []],
    ["Moana", 2016, "movie", ["cartoons", "kids"], "A chief’s daughter sails across the Pacific with a boastful demigod to return a stolen heart to an island goddess.", []],
    ["Zootopia", 2016, "movie", ["cartoons", "kids"], "A rookie rabbit police officer teams up with a con-artist fox to solve a mystery in a city of animals.", ["Zootropolis"]],
    ["Inside Out", 2015, "movie", ["cartoons", "kids"], "Five emotions steer an eleven-year-old girl through a difficult move to a new city.", []],
    ["Beauty and the Beast", 1991, "movie", ["cartoons", "kids"], "A bookish young woman is held in an enchanted castle by a cursed prince, whose servants have become household objects.", []],
    ["Aladdin", 1992, "movie", ["cartoons", "kids"], "A street thief finds a magic lamp and its wise-cracking genie, and poses as a prince to win the sultan’s daughter.", []],
    ["The Little Mermaid", 1989, "movie", ["cartoons", "kids"], "A sea king’s youngest daughter trades her voice to a sea witch for the chance to walk on land.", []],
    ["Snow White and the Seven Dwarfs", 1937, "movie", ["cartoons", "kids"], "A princess hides from her jealous stepmother in a forest cottage that belongs to a band of little miners.", []],
    ["Cinderella", 1950, "movie", ["cartoons", "kids"], "A kind young woman mistreated by her stepmother goes to the royal ball with her fairy godmother’s help and loses a glass slipper.", []],
    ["The Jungle Book", 1967, "movie", ["cartoons", "kids"], "A boy raised by wolves in India is escorted to a human village by a panther and a carefree bear.", []],
    ["Despicable Me", 2010, "movie", ["cartoons", "kids"], "A supervillain plans to steal the Moon and adopts three orphan girls as part of the scheme, helped by his yellow Minions.", []],
    ["Kung Fu Panda", 2008, "movie", ["cartoons", "kids"], "A clumsy, noodle-loving bear is unexpectedly chosen as the Dragon Warrior who must defend the Valley of Peace.", []],
    ["How to Train Your Dragon", 2010, "movie", ["cartoons", "kids"], "A scrawny Viking teenager befriends an injured Night Fury instead of killing it, and changes his village’s ways.", []],
    ["Madagascar", 2005, "movie", ["cartoons", "kids"], "Four pampered zoo animals from New York are shipwrecked on a wild island off the coast of Africa.", []],
    ["Ice Age", 2002, "movie", ["cartoons", "kids"], "A woolly mammoth, a sloth and a sabre-toothed tiger try to return a human baby to its tribe as the glaciers advance.", []],
    ["Wallace & Gromit: The Curse of the Were-Rabbit", 2005, "movie", ["cartoons", "british", "kids"], "An inventor and his clever dog run a humane pest-control business until a giant vegetable-eating beast terrorises the town.", ["Wallace and Gromit", "The Curse of the Were-Rabbit"]],
    ["Chicken Run", 2000, "movie", ["cartoons", "british", "kids"], "Hens on a Yorkshire farm plan a daring escape with the help of a smooth-talking American rooster.", []],
    ["Shaun the Sheep Movie", 2015, "movie", ["cartoons", "british", "kids"], "A mischievous flock heads to the Big City to rescue their farmer, who has lost his memory.", ["Shaun the Sheep"]],
    ["Spirited Away", 2001, "movie", ["cartoons"], "A ten-year-old girl is trapped in a bathhouse for gods after her parents are turned into pigs.", []],
    ["My Neighbor Totoro", 1988, "movie", ["cartoons", "kids"], "Two sisters who move to the countryside befriend a large, furry forest creature that rides a cat-shaped bus.", ["My Neighbour Totoro", "Totoro"]],
    ["Happy Feet", 2006, "movie", ["cartoons", "kids"], "An emperor penguin who cannot sing but can tap-dance struggles to fit in with his colony.", []],
    ["The Polar Express", 2004, "movie", ["cartoons", "kids", "newyear"], "A boy who has stopped believing boards a mysterious night train bound for Santa’s workshop at the top of the world.", []],
    ["A Christmas Carol", 2009, "movie", ["cartoons", "newyear"], "A miserly old man is visited on the night before the holiday by three spirits — of the past, the present and the future.", ["Disney’s A Christmas Carol"]],
    ["The Nightmare Before Christmas", 1993, "movie", ["cartoons", "newyear"], "The king of Halloween Town stumbles through a door into a jolly winter holiday and decides to run it his own way.", []],
    ["Klaus", 2019, "movie", ["cartoons", "kids", "newyear"], "A spoilt postman is sent to a frozen island town in the far north and befriends a reclusive toymaker.", []],
    ["Arthur Christmas", 2011, "movie", ["cartoons", "british", "kids", "newyear"], "Santa’s clumsy younger son races to deliver a single forgotten present before the night is over.", []],
    ["The Snowman", 1982, "movie", ["cartoons", "british", "newyear"], "A boy builds a winter figure in the garden that comes alive at midnight and flies him to the North Pole.", []],
    ["The Muppet Christmas Carol", 1992, "movie", ["hollywood", "kids", "newyear"], "Kermit plays the long-suffering clerk of a miserly businessman who is haunted by three ghosts on the holiday night.", []],
    ["Friends", 1994, "tv", ["series"], "Six twenty-somethings share flats, jobs, break-ups and a favourite coffee shop in Manhattan.", []],
    ["The Simpsons", 1989, "tv", ["series", "cartoons"], "A yellow-skinned family lives in Springfield: a doughnut-loving dad, a blue-haired mum and three kids.", []],
    ["Doctor Who", 2005, "tv", ["series", "british"], "A time-travelling alien flies through space and history in a police box that is bigger on the inside.", []],
    ["Sherlock", 2010, "tv", ["series", "british"], "A brilliant consulting detective and an army doctor back from Afghanistan solve crimes in modern London.", []],
    ["Mr. Bean", 1990, "tv", ["series", "british", "kids"], "A nearly silent, childlike man turns everyday chores into chaos, helped only by his teddy.", ["Mr Bean"]],
    ["Stranger Things", 2016, "tv", ["series"], "Kids in a small Indiana town search for their missing friend and meet a girl with telekinetic powers.", []],
    ["Downton Abbey", 2010, "tv", ["series", "british"], "An aristocratic family and their servants live through the early twentieth century in a grand Yorkshire country house.", []],
    ["Only Fools and Horses", 1981, "tv", ["series", "british"], "Two brothers from Peckham sell dodgy goods from a three-wheeled van, sure that this time next year they will be millionaires.", []],
    ["Fawlty Towers", 1975, "tv", ["series", "british"], "A rude, snobbish hotelier runs a small Torquay hotel with his formidable wife and a hapless waiter from Barcelona.", []],
    ["Gavin & Stacey", 2007, "tv", ["series", "british"], "A young man from Essex and a young woman from Barry fall in love over the phone, uniting two very different families.", ["Gavin and Stacey"]],
    ["The Big Bang Theory", 2007, "tv", ["series"], "Two brilliant but socially awkward physicists find their lives changed when an aspiring actress moves in across the hall.", []],
    ["Modern Family", 2009, "tv", ["series"], "A mockumentary follows three related households in Los Angeles, from a grandfather with a young wife to two dads.", []],
    ["The Mandalorian", 2019, "tv", ["series"], "A lone bounty hunter in a battered helmet protects a small, green, mysterious child across the galaxy.", []],
    ["Bluey", 2018, "tv", ["series", "cartoons", "kids"], "A six-year-old cattle dog puppy turns everyday family life in Brisbane into imaginative games with her little sister.", []],
    ["Peppa Pig", 2004, "tv", ["series", "cartoons", "british", "kids"], "A snorting little girl loves jumping in muddy puddles with her younger brother George.", []],
    ["SpongeBob SquarePants", 1999, "tv", ["series", "cartoons", "kids"], "A cheerful yellow sea creature flips burgers at the Krusty Krab, deep under the sea in Bikini Bottom.", ["SpongeBob"]],
    ["The Muppet Show", 1976, "tv", ["series", "kids"], "Kermit the Frog tries to keep a chaotic variety revue running in an old theatre full of puppets.", []],
    ["Thomas & Friends", 1984, "tv", ["series", "cartoons", "british", "kids"], "Little blue engines puff around the Island of Sodor, trying hard to be really useful.", ["Thomas the Tank Engine", "Thomas and Friends"]],
    ["Babe", 1995, "movie", ["kids"], "A piglet raised by a sheepdog on a farm learns to herd sheep better than any dog.", []],
]
# --- SEEDS_EN END


class KeyMissing(Exception):
    pass


def norm(s):
    s = (s or "").lower().replace("ё", "е")
    s = re.sub(r"[«»\"'`’“”„!?.,:;()\[\]{}\-–—/\\#№*&]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def has_cyr(s):
    return bool(re.search(r"[а-яё]", s or "", re.I))


def is_en(s):
    """An English title: Latin letters and no Cyrillic (TMDB returns the original title when there is no
    English translation, e.g. a Soviet film in Cyrillic)."""
    return bool(s) and bool(re.search(r"[A-Za-z]", s)) and not has_cyr(s) and len(s) <= 90


def plot_line(overview, title):
    """English plot line for «From the plot» from a TMDB overview: the first sentence(s) up to 170 characters,
    40 at least, and no word of the title in it (the same rule as the bundled set) — else none."""
    text = re.sub(r"\s+", " ", overview or "").strip()
    if not text:
        return ""
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z])", text)
    line = ""
    for p in parts:
        if len(line) + len(p) + 1 > 170:
            break
        line = (line + " " + p).strip()
    if not 40 <= len(line) <= 170:
        return ""
    words = [w for w in norm(title).split(" ") if len(w) >= 4 and w not in ("the", "and")]
    low = norm(line).split(" ")
    for w in words:
        stem = w[:max(4, len(w) - 2)]
        if any(d.startswith(stem) for d in low):
            return ""
    return line


def load_config():
    path = os.environ.get("KADR_CONFIG") or os.path.join(HERE, "kadr_config.json")
    cfg = {}
    if os.path.isfile(path):
        with open(path, "r", encoding="utf-8") as f:
            cfg = json.load(f)
        if not isinstance(cfg, dict):
            raise KeyMissing("NO_TMDB_KEY: kadr_config.json должен быть объектом {\"api_key\": \"…\"}")
    key = (os.environ.get("TMDB_API_KEY") or cfg.get("api_key") or "").strip()
    token = (os.environ.get("TMDB_READ_TOKEN") or cfg.get("read_token") or "").strip()
    if key.startswith("eyJ") and not token:        # the long v4 token pasted as api_key
        token, key = key, ""
    if not key and not token:
        raise KeyMissing("NO_TMDB_KEY: нет ключа TMDB — положите его в packs/kadr_config.json "
                         "({\"api_key\": \"…\"}) на сервере хаба и пересоберите набор")
    return {
        "key": key, "token": token,
        "api": (os.environ.get("TMDB_API_BASE") or cfg.get("api_base") or DEFAULT_API).rstrip("/"),
        "budget": float(cfg.get("time_budget_s", 720)),
        "max_items": int(cfg.get("max_items", 800)),
        "exclude": set(str(x) for x in cfg.get("exclude_ids", [])),
        "refresh_days": int(cfg.get("refresh_days", 60)),
    }


class Api(object):
    def __init__(self, ctx, cfg):
        self.ctx, self.cfg = ctx, cfg

    def get(self, path, **params):
        p = {k: v for k, v in params.items() if v is not None}
        headers = {}
        if self.cfg["token"]:
            headers["Authorization"] = "Bearer " + self.cfg["token"]
        else:
            p["api_key"] = self.cfg["key"]
        try:
            return self.ctx.get_json(self.cfg["api"] + path, params=p, headers=headers)
        except Exception as e:
            msg = str(e)
            if "HTTP 401" in msg:
                raise KeyMissing("BAD_TMDB_KEY: TMDB не принял ключ (HTTP 401) — проверьте api_key "
                                 "в packs/kadr_config.json")
            raise


def year_of(r):
    d = r.get("release_date") or r.get("first_air_date") or ""
    return int(d[:4]) if re.match(r"^\d{4}", d) else None


def title_of(r):
    return (r.get("title") or r.get("name") or "").strip()


def original_of(r):
    return (r.get("original_title") or r.get("original_name") or "").strip()


def add_candidate(cands, kind, r, cat, seed=None, lang="ru"):
    key = ("m" if kind == "movie" else "t") + str(r.get("id"))
    c = cands.get(key)
    if c is None:
        c = cands[key] = {"id": key, "k": kind, "tmdb": r.get("id"), "t": title_of(r) if lang == "ru" else "",
                          "o": original_of(r), "y": year_of(r), "v": int(r.get("vote_count") or 0), "cats": [],
                          "backdrop": r.get("backdrop_path"), "adult": bool(r.get("adult")),
                          "seed": False, "alt": [], "d": "", "te": "", "ae": [], "de": "", "ov": "", "seed_en": False}
    if lang == "ru" and not c["t"]:
        c["t"] = title_of(r)
    if lang == "en":
        if not c["te"] and is_en(title_of(r)):
            c["te"] = title_of(r)
        if not c["ov"]:
            c["ov"] = (r.get("overview") or "").strip()
    if cat and cat not in c["cats"]:
        c["cats"].append(cat)
    if seed and lang == "en":
        c["seed_en"] = True
        for cat2 in seed["cats"]:
            if cat2 not in c["cats"]:
                c["cats"].append(cat2)
        c["de"] = seed["d"] or c["de"]
        if c["te"] and c["te"] != seed["t"] and c["te"] not in c["ae"]:
            c["ae"].append(c["te"])
        c["te"] = seed["t"]          # the curated English title (the bundled twin is matched on it)
        for a in list(seed["alt"] or []):
            if a and a not in c["ae"]:
                c["ae"].append(a)
    elif seed:
        c["seed"] = True
        for cat2 in seed["cats"]:
            if cat2 not in c["cats"]:
                c["cats"].append(cat2)
        c["d"] = seed["d"] or c["d"]
        for a in [seed["t"]] + list(seed["alt"] or []) + ([seed["o"]] if seed["o"] else []):
            if a and a not in c["alt"]:
                c["alt"].append(a)
    return c


def pick_frames(doc, fallback):
    """Text-free 16:9 backdrops, best rated first, at most 6."""
    out = []
    for b in (doc or {}).get("backdrops") or []:
        path = b.get("file_path") or ""
        if b.get("iso_639_1") not in (None, "", "xx") or not re.match(r"^/[A-Za-z0-9_.-]+\.(jpg|jpeg|png)$", path):
            continue
        w, h = b.get("width") or 0, b.get("height") or 0
        if w < 780 or not h or not 1.6 <= float(w) / h <= 1.9:
            continue
        out.append((-(b.get("vote_average") or 0), -(b.get("vote_count") or 0), path))
    out.sort()
    paths = [p for _, _, p in out][:6]
    if not paths and fallback:
        paths = [fallback]
    return paths


def build(ctx):
    cfg = load_config()
    api = Api(ctx, cfg)
    started = time.time()
    today = int(time.time() // 86400)

    conf = api.get("/configuration")
    img_base = ((conf or {}).get("images") or {}).get("secure_base_url") or DEFAULT_IMG

    kw = []
    for q in NEWYEAR_KEYWORDS:
        res = api.get("/search/keyword", query=q, page=1)
        for r in (res or {}).get("results") or []:
            if (r.get("name") or "").strip().lower() == q:
                kw.append(str(r["id"]))
    ctx.log("New Year keywords: %s" % (",".join(kw) or "none"))

    cands = {}
    for cat, kind, params, pages in LISTS:
        p = dict(params)
        if "{kw}" in p.get("with_keywords", ""):
            if not kw:
                continue
            p["with_keywords"] = "|".join(kw)
        langs = ("ru",) if p.get("with_original_language") == "ru" else ("ru", "en")
        for page in range(1, pages + 1):
            total, failed = 1, False
            for lang in langs:
                try:
                    res = api.get("/discover/" + kind, language="ru-RU" if lang == "ru" else "en-US",
                                  sort_by="vote_count.desc", include_adult="false", page=page, **p)
                except KeyMissing:
                    raise
                except Exception as e:
                    ctx.log("list %s/%s page %d (%s) failed: %s" % (cat, kind, page, lang, e))
                    failed = True
                    break
                for r in (res or {}).get("results") or []:
                    add_candidate(cands, kind, r, cat, lang=lang)
                total = max(total, int((res or {}).get("total_pages") or 1))
            if failed or page >= total:
                break
    ctx.log("%d candidates from %d lists" % (len(cands), len(LISTS)))

    found = 0
    for s in SEEDS:
        t, y, kind, cats, d, o, alt = s
        seed = {"t": t, "y": y, "k": kind, "cats": cats, "d": d, "o": o, "alt": alt}
        best = None
        # the curated kind first, then the original title, then the other kind (Soviet cartoon series
        # are sometimes filed as single films on TMDB and the other way round)
        for k2, q in ((kind, t), (kind, o), ("tv" if kind == "movie" else "movie", t)):
            if best is not None or not q:
                continue
            try:
                res = api.get("/search/" + k2, query=q, language="ru-RU", page=1, include_adult="false")
            except KeyMissing:
                raise
            except Exception as e:
                ctx.log("search failed for %s: %s" % (q, e))
                continue
            for r in (res or {}).get("results") or []:
                ry = year_of(r)
                if ry is None or abs(ry - y) > 1:
                    continue
                score = (norm(title_of(r)) == norm(t), -abs(ry - y), r.get("vote_count") or 0)
                if best is None or score > best[0]:
                    best = (score, r, k2)
        if best is None:
            ctx.log("seed not found on TMDB: %s (%d)" % (t, y))
            continue
        found += 1
        add_candidate(cands, best[2], best[1], None, seed)
    ctx.log("%d of %d curated films found" % (found, len(SEEDS)))

    # the curated English films: matched on the English lists first (no request), else searched in en-US
    found_en = 0
    by_en = {}
    for c in cands.values():
        if c["te"] and c["y"]:
            by_en.setdefault((c["k"], norm(c["te"])), []).append(c)
    for s in SEEDS_EN:
        t, y, kind, cats, d, alt = s
        seed = {"t": t, "y": y, "k": kind, "cats": cats, "d": d, "alt": alt}
        hit = None
        for c in by_en.get((kind, norm(t)), []):
            if abs(c["y"] - y) <= 1:
                hit = c
        if hit is not None:
            found_en += 1
            r = {"id": hit["tmdb"], "title": hit["te"]}
            add_candidate(cands, kind, r, None, seed, lang="en")
            continue
        best = None
        for k2, q in ((kind, t), ("tv" if kind == "movie" else "movie", t)):
            if best is not None:
                continue
            try:
                res = api.get("/search/" + k2, query=q, language="en-US", page=1, include_adult="false")
            except KeyMissing:
                raise
            except Exception as e:
                ctx.log("search failed for %s: %s" % (q, e))
                continue
            for r in (res or {}).get("results") or []:
                ry = year_of(r)
                if ry is None or abs(ry - y) > 1:
                    continue
                score = (norm(title_of(r)) == norm(t), -abs(ry - y), r.get("vote_count") or 0)
                if best is None or score > best[0]:
                    best = (score, r, k2)
        if best is None:
            ctx.log("English seed not found on TMDB: %s (%d)" % (t, y))
            continue
        found_en += 1
        add_candidate(cands, best[2], best[1], None, seed, lang="en")
    ctx.log("%d of %d curated English films found" % (found_en, len(SEEDS_EN)))

    items = []
    for c in cands.values():
        if not has_cyr(c["t"]):
            c["t"] = ""
        if c["adult"] or not c["y"] or not (c["t"] or c["te"]) or str(c["tmdb"]) in cfg["exclude"] \
                or c["id"] in cfg["exclude"]:
            continue
        if not c["seed"] and not c["seed_en"]:
            if not c["backdrop"]:
                continue
            need = min(MIN_VOTES.get(x, 100) for x in c["cats"]) if c["cats"] else 100
            if c["v"] < need:
                continue
        items.append(c)
    items.sort(key=lambda c: (not (c["seed"] or c["seed_en"]), -c["v"]))
    items = items[:cfg["max_items"]]

    prev = {}
    if isinstance(ctx.previous, dict):
        for it in ctx.previous.get("items") or []:
            if isinstance(it, dict) and it.get("id"):
                prev[it["id"]] = it
    deadline = started + cfg["budget"]
    fetched = reused = 0
    # frames: reuse recent ones from the last good build; fetch the rest while the time budget lasts,
    # most famous first; whatever is left keeps the main backdrop and is completed by the next build
    for c in items:
        old = prev.get(c["id"])
        if old and old.get("img") and old.get("ix") and today - int(old["ix"]) < cfg["refresh_days"]:
            c["img"], c["ix"] = old["img"], old["ix"]
            reused += 1
            continue
        if time.time() < deadline:
            try:
                doc = api.get("/%s/%d/images" % (c["k"], c["tmdb"]), include_image_language="null")
            except KeyMissing:
                raise
            except Exception as e:
                ctx.log("frames failed for %s: %s" % (c["id"], e))
                doc = None
            c["img"] = pick_frames(doc, c["backdrop"] or ((old or {}).get("img") or [None])[0])
            if doc is not None:
                c["ix"] = today
            fetched += 1
        else:
            c["img"] = (old or {}).get("img") or ([c["backdrop"]] if c["backdrop"] else [])
    ctx.log("frames: %d fetched, %d reused, %d waiting for the next build"
            % (fetched, reused, len(items) - fetched - reused))

    out = []
    for c in items:
        alt = []
        for a in [c["o"]] + c["alt"]:
            if a and a != c["t"] and a not in alt and len(a) <= 90:
                alt.append(a)
        it = {"id": c["id"], "k": c["k"], "t": c["t"], "o": c["o"] if c["o"] != c["t"] else "",
              "alt": alt if c["t"] else [], "y": c["y"], "v": c["v"], "cats": [x for x in CATS if x in c["cats"]],
              "img": c.get("img") or []}
        if c.get("ix"):
            it["ix"] = c["ix"]
        if c["d"] and c["t"]:
            it["d"] = c["d"]
        if c["te"]:
            ae = []
            for a in c["ae"] + ([c["o"]] if is_en(c["o"]) else []):
                if a and a != c["te"] and a not in ae and len(a) <= 90:
                    ae.append(a)
            it["te"] = c["te"]
            it["ae"] = ae
            de = c["de"] or plot_line(c["ov"], c["te"])
            if de:
                it["de"] = de
        if it["cats"]:
            out.append(it)
    counts = {}
    for it in out:
        for x in it["cats"]:
            counts[x] = counts.get(x, 0) + 1
    n_ru = sum(1 for it in out if it["t"])
    n_en = sum(1 for it in out if it.get("te"))
    n_de = sum(1 for it in out if it.get("de"))
    ctx.log("%d items (%d with a Russian title, %d with an English title, %d English plot lines): %s"
            % (len(out), n_ru, n_en, n_de, ", ".join("%s %d" % (k, counts.get(k, 0)) for k in CATS)))
    return {"version": 1, "source": "tmdb", "built": time.strftime("%Y-%m-%d"), "img_base": img_base,
            "attribution": ATTRIBUTION, "items": out,
            "stats": {"items": len(out), "cats": counts, "frames_fetched": fetched, "frames_reused": reused,
                      "seeds_found": found, "seeds": len(SEEDS), "seeds_en_found": found_en,
                      "seeds_en": len(SEEDS_EN), "ru_items": n_ru, "en_items": n_en, "en_plots": n_de}}


def validate(data):
    problems = []
    if not isinstance(data, dict) or data.get("version") != 1 or not isinstance(data.get("items"), list):
        return ["wrong shape or version"]
    items = data["items"]
    if len(items) < 50:
        problems.append("too few items: %d" % len(items))
    if not re.match(r"^https?://", data.get("img_base") or ""):
        problems.append("img_base is not a URL")
    ids, names = set(), {}
    with_frames = 0
    for it in items:
        label = "%s %s" % (it.get("id"), it.get("t"))
        if it.get("id") in ids:
            problems.append("duplicate id: " + label)
        ids.add(it.get("id"))
        t, te = it.get("t") or "", it.get("te") or ""
        if t and not has_cyr(t):
            problems.append("no Russian title: " + label)
        if not t and not te:
            problems.append("no title: " + label)
        if te and not is_en(te):
            problems.append("bad English title: " + label)
        if "ae" in it and not isinstance(it["ae"], list):
            problems.append("bad English answers: " + label)
        y = it.get("y")
        if not isinstance(y, int) or not 1895 <= y <= 2100:
            problems.append("bad year: " + label)
        if not it.get("cats") or any(x not in CATS for x in it["cats"]):
            problems.append("bad categories: " + label)
        img = it.get("img")
        if not isinstance(img, list) or any(not re.match(r"^/[A-Za-z0-9_.-]+\.(jpg|jpeg|png)$", p or "") for p in img):
            problems.append("bad frame paths: " + label)
        elif img:
            with_frames += 1
        key = (norm(t) if t else "en:" + norm(te), y)
        if key in names:
            problems.append("same title and year twice: %s / %s" % (names[key], label))
        names[key] = label
    if items and with_frames < len(items) * 0.8:
        problems.append("only %d of %d items have frames" % (with_frames, len(items)))
    return problems
