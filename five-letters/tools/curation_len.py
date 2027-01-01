# -*- coding: utf-8 -*-
"""Hand curation of the answer lists for 4, 6, 7 and 8 letters (1.2.0), applied by tools/build_lengths.py
   on top of tools/derive_lengths.py. Answers are the CUT most frequent candidates of each list (ranked by
   hermitdave/FrequencyWords, OpenSubtitles 2018), minus REMOVE, plus ADD.

   Removed (I read every candidate above the cut): names and brands, nationalities and ethnonyms, religion,
   alcohol, drugs and smoking, sex and the body below the belt, insults, slang and baby talk, death, crime and
   illness (the grim words), grammatical words and forms (English: pronouns, adverbs, past forms, plurals,
   comparatives), diminutives and forms that are not a nominative singular dictionary noun (Russian),
   and words that most adults would not know. ADD: well-known words from below the cut."""

CUT = {('ru', 4): 760, ('ru', 6): 1300, ('ru', 7): 1100, ('ru', 8): 1000,
       ('en', 4): 1000, ('en', 6): 1250, ('en', 7): 1150, ('en', 8): 1100}

REMOVE = {}
ADD = {}

REMOVE[('ru', 4)] = """
чёрт рада секс вино член пиво труп копа сука грех псих урод хрен росс дура очко гроб доза баба кайф финн раса
марс кома морг прах форд выпь рожа герр моча арча лука фига дурь негр кокс спас фриц грек иуда спец бомж араб
торн олух пунш войт чара вено плаз трип мент сбег мета сидр скип батя кока дора вона лажа фиск гиль вика зала
чаёк каин гага лоно эдем гарт эрос тоня серб швед дуля гран киса кура мавр харя бель реал глас дума идиш перс
имам веда рало рыло твин парс сыта донг дежа голь риза джин чело ирод керн шерп эбен галл нюня курд маца бикс
ряса хрыч пейс дыба сван флик гунн гной срам ливр леса отёл хула тета попа рига блуд силь жмот нона вира треф
троп арак скит фифа крон сома шкет хала таль миро бзик грог ринк рант спех уйма храм овен
""".split()
ADD[('ru', 4)] = """
щука блиц крен ишак норд обоз скол лань туба ярмо неон ворс луза лавр паяц соха сход хват сито смак торф ухаб
этюд смог мята ромб стык бита пядь тишь чтец свая межа укор нуга рябь ибис корж лыко путч ткач бриг жгут
""".split()

REMOVE[('ru', 6)] = """
убийца жертва дерьмо смерть дьявол могила картер старое второе сеньор синьор сиська милорд гордон кокаин
братан кретин стерва индеец травка героин сперма китаец цезарь нацист трусик японец оргазм сатана лифчик
бостон пастор алтарь пророк раввин бурбон юпитер фашист расист расизм суицид тампон калека морфин морфий
коньяк честер максим кливер уродец психоз мечеть чёртик дурень брехня тюряга притон старка винтёр кореец
мессия садист бабник титька похоть торчок деррик хоппер корсак атеист халява людоед пьянка упокой кастор
индиец кобель клизма кайзер иранец жратва стрёма мормон голиаф пивная браток мужлан верняк кофеёк кремль
фашизм псалом гадина погром стокер нагота джихад ворюга окорка шарлот топика трепло дьякон рената хорват
монгол талмуд абсент кассия сириец полька мистер отстой болван тупица глупец сидень лгунья киллер подлец
сопляк сортир маньяк гибель агония утроба увечье удушье холера папаня прикол зараза отброс скорбь пройда
рабыня снятие сливка засека сквайр мышьяк биение нагота опилка писака маразм злотый сепсис кальян курево
гопник помета напалм дружка бардак портер троица эскорт братва экстаз паства яичник виконт
""".split()
ADD[('ru', 6)] = []

REMOVE[('ru', 7)] = """
задница ублюдок церковь мамочка папочка насилие выпивка субтитр молитва опухоль француз религия подонок
дамочка негодяй мертвец среднее идиотка милашка матушка мелисса малышок скотина епископ картель бордель
инвалид толстяк пьяница цыпочка дурочка дурачок сутенёр католик милочка помойка инфаркт грешник инсульт
тусовка шиллинг раскрой мадонна часовня ведение испанец монашка дешёвка педофил трущоба лазание еврейка
частное паралич биопсия уродина катетер сладкое викарий сосунок батюшка мученик деточка кончина сифилис
жёнушка писание централ гадёныш апостол выкидыш канадец печение вонючка отродье эрекция язычник выродок
спенсер муженёк пастырь мошонка гордыня сандвич гепатит разврат криптон малярия бастард цыганка зачатие
геноцид косячок мародёр тёлочка ширинка небытие самогон святоша конклав рюмочка малявка азиатка йоркшир
поганец кубинец армянин гонорея проказа изъятие полпути лоббист сиротка семейка ягодица
""".split()
ADD[('ru', 7)] = []

REMOVE[('ru', 8)] = """
убийство наркотик сигарета основное алкоголь дорогуша вскрытие кладбище любовник виктория мерзавец покойник
наркоман вероника интрижка кардинал психопат ирландец британец римлянин монахиня изабелла исповедь супермен
наполеон стерлинг подстава гробница гангстер доченька избиение параноик заповедь сударыня спиртное идиотизм
кадиллак недоумок виселица удушение крещение поличное пьянство стриптиз царствие служение демократ распятие
лейкемия старикан синагога гематома негодник геморрой простата паршивец букмекер некролог чертовка датчанин
божество голубчик знамение погибель пуповина холокост толстуха покаяние бомбёжка архангел ожирение браунинг
вышибала дяденька расправа отмщение дезертир менингит расстрел симбионт таинство барменша портвейн каннибал
макинтош вендетта смертник мерзавка диабетик пилигрим ночлежка панихида саркофаг сшивание кремация сожжение
бельгиец душитель европеец гомункул полжизни сжигание гангрена блудница индианка китаянка сношение столбняк
венчание поедание зачистка уродство мерзость инъекция наркоз
""".split()
ADD[('ru', 8)] = []

# English: grammatical words (pronouns, auxiliaries, prepositions, conjunctions, adverbs, interjections) —
# fine as guesses, dull as answers
EN_FUNCTION = set("""
that what this have your know with just here they like come well will want from when then them were been some
more very only over much sure into than must also such each upon whom onto thou thee unto thus alas afar gosh
whoa ouch whew yuck shoo darn meow woof else less till none both many most even away once goes okay dude hooray
hurrah eureka betcha anyhow versus awhile whilst hereby yonder apiece amidst onward really please should before
always around enough myself anyone anyway nobody though behind almost either cannot rather unless during except
across within itself indeed beyond toward oneself amongst whereas because nothing another without already
tonight exactly against between outside anybody perhaps himself herself whether neither further however whoever
somehow nowhere someday despite instead forever halfway beneath thereby anything together yourself actually
tomorrow everyone probably whatever somebody anywhere although wherever sometime meantime nowadays somewhat
likewise moreover sideways anyplace
""".split())

REMOVE[('en', 4)] = """
said told made came went knew took gave felt kept sent paid held gone done seen wore woke blew drew grew fled
rode sang sung tore torn worn laid hung sunk sank bled fell lent bent rang swam sold wont hell damn kill dead
mike nick matt dean crap sexy butt suck rape slut cock arse nude anal puss puke poop womb lust dope coke drug
jerk dumb babe scum thug pray amen holy pope monk lord hart sire mama papa bomb wine bury tomb coma stab cult
sect info teen bang goon yank dung lice hump hunk chug knob tits soon whoa flew mice feet cant
""".split()
ADD[('en', 4)] = []

REMOVE[('en', 6)] = """
simply hardly nearly surely lately slowly easily barely likely deeply mostly highly merely softly safely nicely
fairly kindly loudly rarely mainly freely gladly dearly partly openly poorly firmly calmly seldom solely wildly
overly wisely widely bodily humbly namely weakly caught bought forgot became stolen fought fallen chosen thrown
spoken beaten struck driven gotten taught learnt dreamt sought bitten shaken undone ridden strung sprung spoilt
proven martin victor warren newton potter tanner wright sierra hamlet laurel bloody sexual virgin breast vagina
faggot condom orgasm erotic rapist nipple crotch uterus herpes fetish sexist junkie heroin addict whisky brandy
liquor cognac sherry scotch bugger retard midget weirdo climax racist racism racial ethnic casino gamble corpse
coffin burial casket morgue murder victim bullet pistol weapon poison cancer kidnap ransom felony gunman lethal
deadly trauma asylum inmate morbid sordid sleazy stench nausea kosher sheikh gospel sermon preach chapel bishop
priest pastor deacon parish mosque shrine church sacred martyr repent sinner sinful voodoo madame french august
guinea heroes wolves knives hooves echoes hotter bigger easier stupid bummer snitch squirt crummy escort seduce
caress suicide pelvis saliva vulgar insane ghetto maniac senile rabies seaman thirty twenty twelve eleven eighty
ninety eighth fourth unlike behalf beside aboard behold whoever reckon
""".split()
ADD[('en', 6)] = []

REMOVE[('en', 7)] = """
thought brought written forgave mistook swollen rebuilt bastard darling goodbye suicide funeral alcohol
gunshot robbery assault torture traitor whiskey cocaine autopsy lesbian shotgun pervert lunatic coroner
execute drunken prophet convict grenade culprit jackass convent slavery bourbon cripple fascist seizure
disease missile jewelry psychic worship surgery divorce illegal violent nuclear madness suspect witness
sheriff majesty earlier biggest younger smaller greater happier smarter quicker cheaper shorter tougher
hottest easiest heavier clearer tighter simpler thinner sweeter quieter thicker funnier crazier weirder
saddest totally quickly finally usually clearly heavily quietly frankly happily awfully shortly closely
luckily legally equally sharply rapidly lightly utterly greatly roughly briefly tightly firstly proudly
rightly vaguely morally bravely blindly freshly swiftly wrongly plainly falsely fifteen sixteen seventy
seventh cyanide gallows syringe smuggle obscene penance pilgrim baptism carcass perjury arsenic firearm
bribery machete inquest bondage atheist fanatic hustler carnage inferno malaria cholera puberty alimony
sensual heinous midwife trinity derrick heather phoenix pacific twitter genesis bologna stabler chuckle
screech chatter clatter addicts anatomy bladder abdomen cleaner sponsor nervous someone through several largely
""".split()
ADD[('en', 7)] = []

REMOVE[('en', 8)] = """
children murderer homicide catholic cemetery assassin abortion gangster morphine stripper massacre sexually
adultery diarrhea biblical impotent covenant oriental chaplain erection indecent drunkard syphilis foreplay
leukemia genocide cannibal sadistic perverse deathbed madhouse nicotine seminary obituary bisexual crucifix
epilepsy cleavage swindler suicidal overdose imbecile dementia mortuary smallpox hangover diabetes diabetic
chastity brethren democrat thatcher rosemary pentagon pregnant narrator sergeant military criminal violence
prisoner religion mistress paranoid almighty fugitive preacher werewolf forensic revolver lingerie sedative
strangle precinct infantry casualty squadron regiment garrison holiness eminence forsaken trespass smuggler
renegade deserter weaponry handcuff dishonor unlawful crusader motorway stricken withheld withdrew withhold
salesmen freshmen potatoes tomatoes happiest prettier brighter earliest luckiest craziest scariest funniest
suddenly honestly recently entirely normally terribly slightly strictly secretly strongly mentally publicly
severely urgently smoothly remotely cowardly silently horribly brutally formally socially politely randomly
casually commonly steadily formerly actively promptly abruptly manually mutually insanely visually forcibly
fiercely lovingly solemnly scarcely thirteen eighteen fourteen nineteen thousand sometime downtown possibly brightly directly properly secondly whenever
stronger furthest panicked forgiven
""".split()
ADD[('en', 8)] = []

# never accepted as a guess (so the TV never "approves" them), on top of tools/make_data_en.py BLOCK
EN_BLOCK_GUESS = set("""
fuck shit cunt piss dick tits twat wank fags nazi slut rape arse cock dyke homo spic kike gook jizz porn
fucks fucked fucker shits shitty cunts pissed dicks twats wanker faggot faggots nigger niggers retard
retards rapist rapists whore whores bitch bitches bastard bastards bollocks blowjob dildo dildos
""".split())

# Russian guesses: the roots of tools/curation.py BLOCK_GUESSES_ROOTS are applied to every length

# ordinary words that contain one of those roots by accident (команда, ожидание…): kept for every length
RU_ROOT_OK = set("""
гребля гребло мандат команда дочурка педикюр печурка скребло икебана хохолок девчурка жидкость мандарин
ожидание ожидалка присучка пуговник саговник скопидом сучкорез сучкоруб трясучка хлебание мандант спидофоб
""".split())

# display spelling fixes: the ranking merged two words that differ only by ё (нёбо "palate" took the count of небо "sky")
RU_DISPLAY = {'нёбо': 'небо'}
