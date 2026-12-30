/* «Офис» — events between rounds. Shapes and effects as in events_bunker.js (meters: budget deadline mor coffee rep it
   health). All texts are original. */
var OF_EVENTS = {
  dilemmas: [
    ["newceo", "Новый генеральный", "Новый директор зовёт на «неформальный завтрак» к семи утра. Явка добровольная. Наверное.", "The new CEO", "The new director invites everyone to an “informal breakfast” at 7 a.m. Attendance is voluntary. Probably.", [
      ["Прийти всем", "Everyone goes", 0.7, "rep+1 mor-1", "Директор доволен и запомнил всех по именам.", "The director is pleased and remembers everyone's name.", "mor-2", "Директор час говорил про «синергию». Все не выспались.", "The director talked about “synergy” for an hour. Nobody got enough sleep."],
      ["Проспать", "Sleep in", 1, "mor+1 rep-1", "Выспались. Директор отметил, кого не было.", "Well rested. The director noted who wasn't there."]]],
    ["audit", "Аудит", "Аудиторы просят доступ ко всем документам. Кое-что лучше бы не показывать.", "The audit", "The auditors want access to every document. Some things are better not shown.", [
      ["Показать всё честно", "Show everything honestly", 0.6, "rep+2", "Аудит прошёл, компания чиста.", "The audit is clean.", "budget-2 rep-1", "Нашлись старые грехи. Штраф.", "Old sins came to light. A fine."],
      ["Кое-что «потерять»", "“Lose” a few things", 0.5, "", "Никто ничего не заметил.", "Nobody noticed a thing.", "rep-3", "Аудиторы заметили. Теперь это в отчёте.", "The auditors noticed. Now it's in the report."]]],
    ["serverdown", "Упал сервер", "В пятницу вечером упал рабочий сервер. Кто-то должен остаться.", "The server is down", "The production server went down on Friday evening. Someone has to stay.", [
      ["Остаться всем отделом", "The whole team stays", 0.8, "it+2 health-1", "К полуночи всё работает. Пицца за счёт компании.", "Everything works by midnight. Pizza on the company.", "health-2 mor-1", "До утра. Выходные испорчены.", "Until morning. The weekend is ruined."],
      ["Подождать до понедельника", "Wait until Monday", 1, "it-2 rep-1", "Клиенты злятся все выходные.", "The clients are angry all weekend."]]],
    ["teambuilding", "Тимбилдинг", "HR предлагает тимбилдинг: веревочный парк или квест.", "Team building", "HR proposes a team-building day: a rope course or an escape room.", [
      ["Верёвочный парк", "The rope course", 0.6, "mor+3", "Все вернулись друзьями.", "Everyone came back as friends.", "health-2", "Двое застряли на высоте, один — с растяжением.", "Two got stuck up high; one sprained an ankle."],
      ["Квест в комнате", "The escape room", 1, "mor+2 budget-1", "Выбрались за 59 минут. Гордость.", "Out in 59 minutes. Pride all round."],
      ["Отказаться", "Decline", 1, "budget+1 mor-1", "Деньги сэкономили, но HR обиделся.", "Money saved, but HR is hurt."]]],
    ["coffee", "Кофемашина сломалась", "Кофе нет. Можно купить новую — или чинить старую своими силами.", "The coffee machine broke", "No coffee. Buy a new one — or fix the old one yourselves.", [
      ["Купить новую", "Buy a new one", 1, "budget-2 coffee+3", "Новая машина варит лучше старой.", "The new machine makes better coffee than the old one."],
      ["Чинить самим", "Fix it ourselves", 0.5, "coffee+2", "Починили скрепкой и изолентой!", "Fixed with a paperclip and duct tape!", "coffee-1 it-1", "Теперь не работают и кофемашина, и розетка.", "Now neither the coffee machine nor the socket works."]]],
    ["deadline", "Дедлайн", "Клиент просит сдать проект на неделю раньше. Обещает бонус.", "The deadline", "The client asks for the project a week early. They promise a bonus.", [
      ["Согласиться", "Agree", 0.6, "budget+2 health-1", "Успели! Бонус получен.", "Made it! The bonus is ours.", "rep-2 health-2", "Не успели. Клиент недоволен, люди без сил.", "Didn't make it. The client is unhappy and people are exhausted."],
      ["Отказать", "Say no", 1, "rep-1", "Клиент поворчал, но остался.", "The client grumbled but stayed."]]],
    ["party", "Новогодний корпоратив", "Ресторан или скромно в офисе?", "The New Year party", "A restaurant, or something modest in the office?", [
      ["Ресторан с ведущим", "A restaurant with an MC", 0.7, "budget-2 mor+3", "Лучший вечер года.", "The best night of the year.", "budget-2 rep-1", "Видео с танцами бухгалтерии разошлось по сети.", "A video of accounts dancing went viral."],
      ["Пицца в офисе", "Pizza in the office", 1, "mor+1", "Скромно, но душевно.", "Modest, but heartfelt."]]],
    ["fourday", "Четырёхдневка", "Сотрудники просят четырёхдневную неделю.", "A four-day week", "The staff ask for a four-day week.", [
      ["Попробовать", "Try it", 0.6, "mor+2 health+2", "Работают меньше, успевают столько же.", "They work less and get just as much done.", "deadline-2", "Сроки поехали.", "The deadlines are slipping."],
      ["Нет", "No", 1, "mor-2", "Все работают дальше. Без энтузиазма.", "Everyone carries on. Without enthusiasm."]]],
    ["intern", "Стажёр-вундеркинд", "Пришёл студент, который говорит, что перепишет всю систему за выходные.", "The whizz-kid intern", "A student turns up saying he'll rewrite the whole system over the weekend.", [
      ["Дать попробовать", "Let him try", 0.4, "it+3 deadline+1", "Он не врал. Это гений.", "He wasn't lying. He's a genius.", "it-2", "Система не запускается. Студент исчез.", "The system won't start. The student has vanished."],
      ["Отправить делать кофе", "Send him to make coffee", 1, "coffee+1", "Кофе у него получается отличный.", "He makes excellent coffee."]]],
    ["openspace", "Переезд в опенспейс", "Кабинеты сносят. Все будут сидеть вместе.", "Moving to open plan", "The offices are being knocked through. Everyone will sit together.", [
      ["Согласиться", "Go along with it", 0.5, "mor+1 deadline+1", "Общаться стало проще.", "Talking got easier.", "mor-2 health-1", "Шумно, тесно, все в наушниках.", "Noisy, cramped, everyone wearing headphones."],
      ["Бороться за кабинеты", "Fight for the offices", 0.5, "mor+1", "Кабинеты отстояли!", "The offices are saved!", "rep-1 mor-1", "Директор запомнил, кто был против.", "The director remembers who objected."]]],
    ["robot", "Робот вместо отчётов", "Предлагают отдать все отчёты программе-генератору.", "A robot for the reports", "Someone suggests handing all the reports to a report generator.", [
      ["Отдать", "Hand them over", 0.6, "deadline+2", "Отчёты пишутся сами. Чудо.", "The reports write themselves. A miracle.", "rep-2", "Программа выдумала цифры, клиент заметил.", "The program made up the numbers and the client noticed."],
      ["Писать по старинке", "Do it the old way", 1, "deadline-1", "Медленно, зато правда.", "Slow, but true."]]],
    ["poach", "Предложение от конкурента", "Конкурент зовёт ваших лучших сотрудников на собеседование.", "An offer from a competitor", "A competitor is inviting your best people to interviews.", [
      ["Повысить зарплаты", "Raise salaries", 1, "budget-3 mor+2", "Все остались — и довольны.", "Everyone stays — and they're happy."],
      ["Ничего не делать", "Do nothing", 0.5, "", "Никто не ушёл. Пока.", "Nobody left. For now.", "mor-2 deadline-1", "Двое ушли. Работа встала.", "Two people left. Work stalled."]]],
    ["charity", "Благотворительный марафон", "Компании предлагают пробежать марафон ради детского фонда.", "A charity marathon", "The company is invited to run a marathon for a children's fund.", [
      ["Бежим!", "Let's run!", 0.8, "rep+2 health+1", "Медали и фото в новостях.", "Medals and photos in the news.", "health-2", "Половина сошла на пятом километре.", "Half dropped out at five kilometres."],
      ["Просто перевести деньги", "Just donate money", 1, "budget-1 rep+1", "Скромно и достойно.", "Modest and decent."]]],
    ["phishing", "Подозрительное письмо", "Бухгалтерия получила письмо «от директора» с просьбой срочно перевести деньги.", "A suspicious email", "Accounts got an email “from the director” asking for an urgent transfer.", [
      ["Перепроверить звонком", "Double-check by phone", 1, "it+1", "Мошенники разоблачены.", "The fraudsters are exposed."],
      ["Перевести, директор же просит", "Transfer it, the director asked", 0.1, "", "Повезло: это правда был директор.", "Lucky: it really was the director.", "budget-4", "Деньги ушли мошенникам.", "The money went to fraudsters."]]],
    ["mascot", "Корпоративный талисман", "Маркетинг хочет ростовую куклу-талисман на всех мероприятиях.", "A company mascot", "Marketing wants a mascot costume at every event.", [
      ["Да!", "Yes!", 0.6, "rep+2 mor+1", "Талисман стал звездой соцсетей.", "The mascot is a social-media star.", "rep-1 budget-1", "Костюм страшный. Дети плачут.", "The costume is terrifying. Children cry."],
      ["Нет", "No", 1, "", "Маркетинг грустит.", "Marketing is sad."]]],
    ["dog", "Собака в офисе", "Сотрудники просят разрешить приводить собак.", "Dogs in the office", "Staff ask to be allowed to bring dogs in.", [
      ["Разрешить", "Allow it", 0.7, "mor+3", "Офис стал добрее.", "The office got kinder.", "mor+1 health-1", "У двоих аллергия.", "Two people are allergic."],
      ["Запретить", "Forbid it", 1, "mor-1", "Чисто, тихо, скучно.", "Clean, quiet, boring."]]],
    ["bonus", "Годовые премии", "Денег на премии хватит либо всем понемногу, либо лучшим по-крупному.", "Annual bonuses", "There's enough for either a little bonus for everyone or a big one for the best.", [
      ["Всем поровну", "Everyone equally", 1, "budget-2 mor+2", "Справедливо. Все довольны.", "Fair. Everyone's happy."],
      ["Лучшим", "The best", 0.5, "budget-2 deadline+2", "Лучшие стали ещё лучше.", "The best got even better.", "budget-2 mor-2", "Остальные обиделись.", "Everyone else took offence."]]],
    ["press", "Звонок журналиста", "Журналист спрашивает про слухи о сокращениях.", "A journalist calls", "A journalist asks about rumours of layoffs.", [
      ["Всё отрицать", "Deny everything", 0.5, "", "Журналист поверил.", "The journalist believed it.", "rep-2", "Статья вышла с заголовком «Компания врёт».", "The article ran under the headline “The company lies”."],
      ["Рассказать честно", "Tell the truth", 1, "rep+1 mor-1", "Честность оценили. Сотрудники напряглись.", "The honesty was appreciated. The staff got nervous."]]],
    ["hackathon", "Хакатон", "Устроить выходные хакатоны с призами?", "A hackathon", "Hold a weekend hackathon with prizes?", [
      ["Устроить", "Hold it", 0.7, "it+2 mor+1", "Три новых идеи и одна рабочая.", "Three new ideas and one that works.", "health-1 mor-1", "Все не спали два дня. Идей ноль.", "Nobody slept for two days. Zero ideas."],
      ["Не надо", "No thanks", 1, "", "Выходные — для отдыха.", "Weekends are for resting."]]],
    ["anonymous", "Анонимный опрос", "HR запускает «анонимный» опрос о руководстве.", "An anonymous survey", "HR launches an “anonymous” survey about management.", [
      ["Писать честно", "Answer honestly", 0.5, "mor+2", "Руководство услышало и кое-что поменяло.", "Management listened and changed a few things.", "reveal mor-1", "Опрос оказался не очень анонимным.", "The survey turned out to be not very anonymous."],
      ["Писать «всё отлично»", "Answer “all great”", 1, "", "Всё отлично. Как всегда.", "All great. As always."]]],
    ["relocation", "Офис за городом", "Предлагают переехать в дешёвый офис за городом.", "An office out of town", "There's an offer to move to a cheaper office out of town.", [
      ["Переехать", "Move", 1, "budget+3 mor-2", "Экономия огромная. Дорога — тоже.", "Huge savings. A huge commute too."],
      ["Остаться", "Stay", 1, "budget-1", "Дорого, но привычно.", "Expensive, but familiar."]]],
    ["lunch", "Бесплатные обеды", "Компания может кормить всех обедами — за счёт премий.", "Free lunches", "The company can feed everyone lunch — out of the bonuses.", [
      ["Да, обеды", "Yes, lunches", 1, "health+2 mor+1 budget-1", "Сытый офис — довольный офис.", "A fed office is a happy office."],
      ["Нет, премии", "No, bonuses", 1, "mor+1", "Каждый ест что хочет.", "Everyone eats what they like."]]],
    ["mistake", "Ошибка в рассылке", "Кто-то отправил всем клиентам письмо с чужими ценами.", "A mailing mistake", "Someone sent every client an email with someone else's prices.", [
      ["Извиниться публично", "Apologise publicly", 1, "rep-1 mor+1", "Клиенты оценили честность.", "Clients appreciated the honesty."],
      ["Сделать вид, что так задумано", "Pretend it was on purpose", 0.4, "rep+1", "Клиенты решили, что это акция. Продажи выросли!", "Clients thought it was a promotion. Sales went up!", "rep-3", "Не прокатило.", "It didn't work."]]],
    ["secret", "Найден чужой отчёт", "В принтере лежит отчёт о том, кого собираются сократить.", "A report left behind", "There's a report in the printer about who's going to be let go.", [
      ["Прочитать вслух", "Read it out", 1, "reveal mor-2", "Теперь все знают кое-что лишнее.", "Now everyone knows a little too much."],
      ["Вернуть в отдел кадров", "Return it to HR", 1, "rep+1", "HR благодарит. Тайна остаётся тайной.", "HR says thanks. The secret stays secret."]]],
    ["wellness", "День здоровья", "Предлагают вместо работы день йоги и медитации.", "A wellness day", "Someone suggests a day of yoga and meditation instead of work.", [
      ["Провести", "Do it", 1, "health+2 mor+1 deadline-1", "Все спокойны и растянуты.", "Everyone is calm and stretched out."],
      ["Работать", "Work", 1, "deadline+1 health-1", "Работа идёт, спина ноет.", "The work gets done; backs ache."]]]
  ],
  events: [
    ["friday", "Короткая пятница", "Отпустили пораньше.", "A short Friday", "Everyone gets to leave early.", "mor+1"],
    ["printer", "Сломался принтер", "Опять.", "The printer is broken", "Again.", "deadline-1"],
    ["client", "Новый клиент", "Пришёл сам, по рекомендации.", "A new client", "Came by recommendation, all on their own.", "budget+2"],
    ["birthday", "День рождения в отделе", "Торт и песня. Работа подождёт.", "A birthday in the team", "Cake and a song. Work can wait.", "mor+1 deadline-1"],
    ["review", "Хороший отзыв", "Клиент написал благодарность директору.", "A good review", "A client wrote a thank-you letter to the director.", "rep+1 mor+1"],
    ["outage", "Мигает свет", "Серверы перезагрузились сами.", "Flickering lights", "The servers rebooted on their own.", "it-1"],
    ["rumour", "Слухи в курилке", "Кто-то что-то знает про кого-то.", "Rumours by the smoking area", "Someone knows something about someone.", "reveal"],
    ["cold", "Кондиционер на +16", "Половина офиса простыла.", "Air con on 16 °C", "Half the office has caught a cold.", "sick"],
    ["beans", "Поставка кофе", "Привезли мешок хорошего зерна.", "A coffee delivery", "A sack of good beans has arrived.", "coffee+2"],
    ["lost", "Пропажа из ящика", "Из чьего-то ящика всё исчезло.", "Something missing from a drawer", "Someone's drawer has been emptied.", "bagloss"],
    ["gift", "Подарок от партнёра", "Партнёр прислал корзину и загадочный конверт.", "A gift from a partner", "A partner sent a hamper and a mysterious envelope.", "special"],
    ["leak", "Протечка", "С потолка капает прямо на сервер.", "A leak", "Water is dripping from the ceiling right onto a server.", "it-1 budget-1"],
    ["news", "Отраслевые новости", "Аналитики предсказывают, что ждёт рынок.", "Industry news", "Analysts predict what's coming for the market.", "peek"],
    ["massage", "Массаж в офисе", "Пришёл массажист. Очередь до вечера.", "A massage in the office", "A massage therapist came in. The queue lasts until evening.", "health+1 mor+1"]
  ]
};
if (typeof module !== 'undefined' && module.exports) { module.exports = OF_EVENTS; }
