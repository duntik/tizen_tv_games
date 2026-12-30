/* «Полис» — events between rounds, Greek style. Shapes and effects as in events_bunker.js, plus:
   soulup / souldown (a random citizen's soul grows better / worse), decline (the regime falls one step in Plato's
   cycle), restore (a philosopher-king brings back aristocracy, if a philosopher is inside the walls),
   hemlock (the wisest citizen inside is ostracised at once). All texts are original. */
var PL_EVENTS = {
  dilemmas: [
    ["oracle", "Дельфийский оракул", "Пифия в дыму произносит загадку: «Беда придёт оттуда, откуда вы ждёте помощи». Послать богатые дары, чтобы спросить ещё раз?", "The oracle at Delphi", "In the smoke the priestess speaks a riddle: “Trouble will come from where you expect help.” Send rich gifts to ask again?", [
      ["Послать дары и спросить", "Send gifts and ask", 1, "gold-2 peek faith+1", "Второй ответ яснее первого: все видят, какая беда ждёт город.", "The second answer is clearer: everyone sees which trouble awaits the city."],
      ["Довольствоваться загадкой", "Make do with the riddle", 1, "", "Загадку записывают на стене булевтерия и спорят о ней до хрипоты.", "The riddle is written on the council-house wall and argued over until everyone is hoarse."]]],
    ["symposium", "Симпосий", "Богатый гражданин зовёт всех на пир: вино, флейтистки и разговоры о любви и справедливости.", "A symposium", "A rich citizen invites everyone to a banquet: wine, pipers and talk of love and justice.", [
      ["Идти всем", "Everyone goes", 0.6, "harm+2 soulup", "Ночь разговоров: кто-то из гостей уходит мудрее, чем пришёл.", "A night of talk: one guest leaves wiser than they came.", "harm+1 souldown", "Вино лилось рекой. Кое-кто наутро стал хуже, чем был.", "Wine flowed freely. By morning someone was the worse for it."],
      ["Остаться дома", "Stay at home", 1, "", "Пир прошёл без вас. Говорят, было весело.", "The banquet went on without you. They say it was fun."]]],
    ["olympics", "Олимпийские игры", "Город может послать атлетов в Олимпию. Дорого, но слава — навсегда.", "The Olympic Games", "The city can send athletes to Olympia. Expensive, but glory lasts forever.", [
      ["Послать атлетов", "Send athletes", 0.5, "gold-2 harm+3 faith+1", "Венок из оливы! Город гуляет неделю.", "An olive wreath! The city celebrates for a week.", "gold-2 harm-1", "Атлеты вернулись без венка и с синяками.", "The athletes came home without a wreath and with bruises."],
      ["Сберечь серебро", "Save the silver", 1, "gold+1", "Серебро в казне, а слава — у соседей.", "The silver stays in the treasury, and the glory goes to the neighbours."]]],
    ["trial", "Суд над мудрецом", "Мудреца обвиняют в том, что он развращает юношество и не чтит богов. Народ решает: цикута, изгнание или оправдание.", "The trial of a sage", "A sage is accused of corrupting the young and dishonouring the gods. The people decide: hemlock, exile or acquittal.", [
      ["Цикута", "Hemlock", 1, "hemlock faith+1 harm-2", "Приговор исполнен. Мудрейший гражданин покидает город навсегда — а город теряет покой.", "The sentence is carried out. The wisest citizen leaves the city for ever — and the city loses its peace."],
      ["Оправдать", "Acquit", 1, "faith-1 soulup", "Мудрец оправдан и продолжает учить. Кто-то из учеников становится лучше.", "The sage is acquitted and goes on teaching. One of the students becomes a better person."],
      ["Запретить учить", "Forbid teaching", 1, "harm-1", "Мудрец молчит. Юноши скучают.", "The sage falls silent. The young are bored."]]],
    ["persianenvoy", "Посол из Персии", "Персидский посол привёз золото и просит землю и воду — знак покорности.", "An envoy from Persia", "A Persian envoy has brought gold and asks for earth and water — a sign of submission.", [
      ["Взять золото", "Take the gold", 1, "gold+4 harm-2 decline", "Казна полна, но гордость города задета. Власть меняется к худшему.", "The treasury is full, but the city's pride is wounded. The government changes for the worse."],
      ["Прогнать посла", "Send the envoy away", 0.6, "harm+2 walls+1", "Город гордится собой. Персы пока молчат.", "The city is proud of itself. The Persians say nothing for now.", "harm+1 walls-2", "Город горд, но персы запомнили обиду.", "The city is proud, but the Persians remember the insult."]]],
    ["dionysia", "Праздник Диониса", "Великие Дионисии: три дня трагедий, комедий и вина. Устроить с размахом?", "The festival of Dionysus", "The Great Dionysia: three days of tragedies, comedies and wine. Celebrate in style?", [
      ["С размахом!", "In style!", 0.7, "gold-2 harm+3", "Новая трагедия заставила плакать весь театр.", "A new tragedy had the whole theatre in tears.", "gold-2 health-1", "Три дня без сна и меры. Город болеет с похмелья.", "Three days without sleep or moderation. The city is nursing a hangover."],
      ["Скромно", "Modestly", 1, "harm+1", "Один день и одна комедия. Тоже неплохо.", "One day and one comedy. Not bad either."]]],
    ["comet", "Комета", "В небе комета с огненным хвостом. Жрецы требуют жертв, астрономы смеются.", "A comet", "A comet with a fiery tail fills the sky. The priests demand sacrifices; the astronomers laugh.", [
      ["Принести жертвы", "Make sacrifices", 1, "grain-1 faith+2", "Сто быков у алтаря. Люди успокоились.", "A hundred oxen at the altar. People calm down."],
      ["Послушать астрономов", "Listen to the astronomers", 0.5, "harm+1 soulup", "Учёные правы: камень пролетел мимо. Город стал чуть мудрее.", "The scientists were right: the rock flew past. The city is a little wiser.", "faith-2", "Учёные правы, но жрецы обижены и предрекают беды.", "The scientists were right, but the priests are offended and predict disaster."]]],
    ["ostracismday", "День черепков", "Собрание предлагает внеочередной остракизм: на черепке пишут имя самого опасного.", "Shard day", "The assembly proposes an extra ostracism: everyone scratches the most dangerous name on a shard.", [
      ["Провести", "Hold it", 1, "reveal harm-1", "Перед голосованием каждому пришлось открыть одну тайну.", "Before the vote, someone had to reveal a secret."],
      ["Отклонить", "Reject it", 1, "harm+1", "Черепки остаются в корзине.", "The shards stay in the basket."]]],
    ["walls", "Стены или храм", "Серебра хватит на одно: укрепить стены или достроить храм.", "Walls or temple", "There's silver for one thing: strengthen the walls or finish the temple.", [
      ["Стены", "The walls", 1, "walls+3 faith-1", "Стены выше человеческого роста. Боги подождут.", "The walls are taller than a man. The gods can wait."],
      ["Храм", "The temple", 1, "faith+3 walls-1", "Храм сияет мрамором. Стены по-прежнему в трещинах.", "The temple gleams with marble. The walls are still cracked."]]],
    ["stranger", "Чужеземец-врач", "У ворот врач из далёкой страны. Просит пустить его в город.", "A foreign physician", "A physician from a distant land is at the gates and asks to be let in.", [
      ["Впустить", "Let him in", 0.6, "health+3 cure", "Он вылечил того, кого не могли вылечить наши.", "He cured someone our own physicians couldn't.", "health-2 sick", "Он привёз с собой не только травы, но и лихорадку.", "He brought more than herbs — he brought a fever."],
      ["Отказать", "Turn him away", 1, "", "Ворота закрыты. Чужие нам не нужны.", "The gates stay shut. We don't need strangers."]]],
    ["colony", "Корабль в колонию", "Можно отправить корабль с переселенцами в далёкую колонию.", "A ship to the colony", "A ship with settlers could be sent to a distant colony.", [
      ["Отправить", "Send it", 0.6, "grain+2 gold+1", "Колония присылает зерно и благодарность.", "The colony sends grain and gratitude.", "gold-2", "Корабль пропал в море.", "The ship was lost at sea."],
      ["Не рисковать", "Don't risk it", 1, "", "Корабль остаётся в гавани.", "The ship stays in harbour."]]],
    ["grove", "Священная роща", "Для новых стен нужен лес. Ближайший — священная роща Артемиды.", "The sacred grove", "The new walls need timber. The nearest is Artemis's sacred grove.", [
      ["Рубить", "Cut it down", 1, "walls+3 faith-3", "Стены выросли. Богиня, говорят, не простит.", "The walls rise. The goddess, they say, will not forgive."],
      ["Не трогать", "Leave it", 1, "faith+1", "Роща шумит, стены ждут.", "The grove rustles; the walls wait."]]],
    ["debts", "Отмена долгов", "Беднота требует отменить все долги. Богатые грозят уйти.", "Cancelling the debts", "The poor demand that all debts be cancelled. The rich threaten to leave.", [
      ["Отменить долги", "Cancel them", 1, "harm+2 gold-2 decline", "Беднота ликует, богатые затаили злобу. Власть меняет облик.", "The poor rejoice and the rich hold a grudge. The government changes shape."],
      ["Оставить как есть", "Leave things as they are", 1, "harm-2 gold+1", "Казна цела, на агоре ворчат.", "The treasury is intact, and the agora grumbles."]]],
    ["philosopherking", "Мудрец у власти", "Граждане предлагают отдать власть самому мудрому из них.", "A sage in power", "The citizens propose handing power to the wisest among them.", [
      ["Отдать власть мудрецу", "Give the sage power", 1, "restore", "Если в стенах есть философ, город возвращается к правлению лучших.", "If there is a philosopher inside the walls, the city returns to the rule of the best."],
      ["Оставить как есть", "Keep things as they are", 1, "", "Мудрецы пусть думают, а правят пусть другие.", "Let the sages think and others rule."]]],
    ["games", "Состязание поэтов", "Устроить состязание поэтов с призом из казны?", "A poetry contest", "Hold a poetry contest with a prize from the treasury?", [
      ["Устроить", "Hold it", 1, "gold-1 harm+2", "Победитель читал до рассвета. Никто не ушёл.", "The winner recited until dawn. Nobody left."],
      ["Не тратиться", "Not worth the silver", 1, "", "Поэты читают бесплатно на углах.", "The poets recite for free on street corners."]]],
    ["omen", "Знамение", "Орёл уронил змею на агору. Что это значит?", "An omen", "An eagle dropped a snake on the agora. What does it mean?", [
      ["Спросить жрецов", "Ask the priests", 1, "faith+1 peek", "Жрецы толкуют знамение — и угадывают, какая беда идёт.", "The priests read the omen — and guess which trouble is coming."],
      ["Посмеяться", "Laugh it off", 1, "faith-1 harm+1", "Змею отнесли в храм. Орла никто не видел.", "The snake was taken to the temple. Nobody saw the eagle again."]]],
    ["tax", "Налог на триеры", "Богатым предлагают снарядить по кораблю за свой счёт.", "The trireme tax", "The rich are asked to fit out a ship each at their own expense.", [
      ["Обязать богатых", "Make the rich pay", 1, "walls+2 harm-1", "Флот растёт, богатые ворчат.", "The fleet grows; the rich grumble."],
      ["Платить из казны", "Pay from the treasury", 1, "gold-2 walls+2", "Флот растёт, казна худеет.", "The fleet grows; the treasury shrinks."]]],
    ["wedding", "Свадьба в городе", "Две знатные семьи женят детей. Позвать весь город?", "A city wedding", "Two great families are marrying their children. Invite the whole city?", [
      ["Позвать всех", "Invite everyone", 1, "grain-1 harm+2", "Танцы до утра и мир между семьями.", "Dancing until dawn and peace between the families."],
      ["Тихо, по-семейному", "Quietly, family only", 1, "harm-1", "Небогатые обиделись.", "The poorer folk are offended."]]],
    ["spartanoffer", "Союз со Спартой", "Спарта предлагает союз против персов. Взамен — подчиняться её царям в войне.", "An alliance with Sparta", "Sparta offers an alliance against Persia. In return, obey its kings in war.", [
      ["Заключить союз", "Make the alliance", 1, "walls+3 harm-1", "Красные плащи на стенах. Спокойно, но не по-нашему.", "Red cloaks on the walls. Safe, but not our way."],
      ["Отказать", "Refuse", 1, "harm+1", "Город сам по себе. Гордо и опасно.", "The city stands alone. Proud and dangerous."]]],
    ["mysteries", "Мистерии", "Вступить ли городу в тайные мистерии Деметры?", "The Mysteries", "Should the city be initiated into the secret Mysteries of Demeter?", [
      ["Вступить", "Be initiated", 0.7, "faith+2 grain+1 soulup", "Обряд меняет людей: кто-то возвращается иным.", "The rite changes people: one returns transformed.", "faith+1", "Обряд прошёл, но тайна оказалась скромнее ожиданий.", "The rite was performed, but the secret turned out more modest than expected."],
      ["Не тревожить богов", "Don't trouble the gods", 1, "", "Богиня молчит. Поля тоже.", "The goddess is silent. So are the fields."]]],
    ["silver", "Новая жила", "В рудниках нашли новую жилу серебра. Раздать гражданам или строить флот?", "A new seam", "A new seam of silver has been found in the mines. Share it among the citizens or build a fleet?", [
      ["Раздать гражданам", "Share it out", 1, "harm+2 souldown", "Все довольны. Кое-кто начинает любить серебро больше, чем город.", "Everyone is pleased. Someone starts to love silver more than the city."],
      ["Строить флот", "Build a fleet", 1, "walls+2 gold+1", "Двадцать новых триер у причала.", "Twenty new triremes at the quay."]]],
    ["refugees", "Беженцы", "К воротам пришли беженцы из сожжённого соседнего города.", "Refugees", "Refugees from a burned neighbouring city have come to the gates.", [
      ["Принять", "Take them in", 0.6, "grain-2 harm+1 walls+1", "Беженцы встали на стены вместе с нашими.", "The refugees took their place on the walls beside our own.", "grain-2 sick", "Беженцы принесли болезнь.", "The refugees brought sickness."],
      ["Закрыть ворота", "Shut the gates", 1, "harm-2 faith-1", "Зевс, покровитель странников, всё видел.", "Zeus, protector of strangers, saw everything."]]],
    ["statue", "Статуя тирана", "На агоре нашли старую статую тирана. Разбить или оставить как память?", "The tyrant's statue", "An old statue of a tyrant has been found in the agora. Smash it or keep it as a reminder?", [
      ["Разбить", "Smash it", 1, "harm+1", "Осколки разобрали на сувениры.", "The pieces were taken away as souvenirs."],
      ["Оставить как память", "Keep it as a reminder", 0.6, "soulup", "Статуя напоминает, чем кончается власть одного.", "The statue reminds everyone how one-man rule ends.", "souldown", "Кое-кто смотрит на статую слишком долго и мечтательно.", "Someone looks at the statue a little too long, and dreamily."]]],
    ["sibyl", "Книги сивиллы", "Старуха продаёт девять пророческих книг. Цена высока.", "The sibyl's books", "An old woman is selling nine books of prophecy. The price is steep.", [
      ["Купить", "Buy them", 1, "gold-3 peek faith+1", "Книги говорят ясно: вот что ждёт город.", "The books speak plainly: here is what awaits the city."],
      ["Торговаться", "Haggle", 0.5, "gold-1 peek", "Старуха сжигает три книги, но остальные отдаёт дешевле.", "The old woman burns three books but sells the rest for less.", "", "Старуха сжигает все книги и уходит.", "The old woman burns every book and walks away."]]],
    ["truce", "Священное перемирие", "Соседи предлагают перемирие на время игр.", "A sacred truce", "The neighbours propose a truce for the duration of the games.", [
      ["Принять", "Accept", 1, "harm+1 walls-1", "Тишина на границе. Стражу распустили по домам.", "Quiet on the border. The guards were sent home."],
      ["Отказать", "Refuse", 1, "walls+1 faith-1", "Стража на стенах. Боги недовольны.", "The guards stay on the walls. The gods are displeased."]]]
  ],
  events: [
    ["harvest", "Добрый урожай", "Деметра щедра в этом году.", "A good harvest", "Demeter is generous this year.", "grain+2"],
    ["ship", "Корабль с зерном", "В гавань вошёл корабль из Египта.", "A grain ship", "A ship from Egypt has entered the harbour.", "grain+1 gold+1"],
    ["drywell", "Колодец пересох", "Один из колодцев иссяк.", "A well runs dry", "One of the wells has dried up.", "water-1"],
    ["rumour", "Шёпот на агоре", "Говорят, кто-то скрывает своё прошлое.", "Whispers in the agora", "They say someone is hiding their past.", "reveal"],
    ["fever", "Лихорадка", "В нижнем городе кто-то слёг.", "Fever", "Someone in the lower city has fallen ill.", "sick"],
    ["owl", "Сова на акрополе", "Сова Афины села на стену — добрый знак.", "An owl on the acropolis", "Athena's owl has landed on the wall — a good sign.", "faith+1 harm+1"],
    ["lightning", "Молния", "Молния ударила в оливу у храма.", "Lightning", "Lightning struck the olive tree by the temple.", "faith-1"],
    ["theft", "Кража", "У кого-то пропало имущество.", "A theft", "Someone's property has gone missing.", "bagloss"],
    ["gift", "Дар богов", "На ступенях храма нашли таинственный дар.", "A gift of the gods", "A mysterious gift was found on the temple steps.", "special"],
    ["luxury", "Мода на роскошь", "Все вдруг захотели пурпур и золото.", "A craze for luxury", "Suddenly everyone wants purple and gold.", "gold-1 souldown"],
    ["teacher", "Странствующий мудрец", "В городе неделю учил бродячий мудрец.", "A wandering sage", "A wandering sage taught in the city for a week.", "soulup"],
    ["drought", "Знойное лето", "Жара, пыль и сухие колосья.", "A scorching summer", "Heat, dust and dry ears of wheat.", "grain-1"],
    ["prophecy", "Сон жрицы", "Жрице приснилось, что ждёт город.", "The priestess's dream", "The priestess dreamed of what awaits the city.", "peek"],
    ["feast", "Общий пир", "Город накрыл столы прямо на улицах.", "A street feast", "The city set tables right in the streets.", "harm+2 grain-1"]
  ]
};
if (typeof module !== 'undefined' && module.exports) { module.exports = PL_EVENTS; }
