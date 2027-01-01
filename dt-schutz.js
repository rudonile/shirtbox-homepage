// Schutzfilter: geschützte Namen (Marken, Logos, Vereine/Ligen, Figuren aus Film/Comic/Spiel, berühmte Personen)
// werden aus dem Kundenwunsch entfernt, BEVOR die KI startet. Kostet nichts (läuft im Browser).
// Zusätzlich verbietet die KI-Regel (KI_SCHUTZREGEL) Marken/Logos/Figuren – auch auf hochgeladenen Fotos.
//
// Zusätzlich FIGUREN_REGEL: Ohne Namen im Wunsch ("Anime-Figuren") zeichnet die KI sonst gerne bekannte Serienfiguren.
//
// Liste erweitern: einfach Namen klein geschrieben in die passende Gruppe eintragen (Umlaute egal).
// MEHRDEUTIG = Wörter, die auch etwas Normales bedeuten (Apple = Apfel, Puma = Tier): die werden nur entfernt,
// wenn in der Nähe „Logo“, „Marke“, „Schriftzug“, „Trikot“ usw. steht.

const MARKEN = `
nike, adidas, reebok, under armour, new balance, asics, fila, umbro, le coq sportif, ellesse, sergio tacchini,
the north face, north face, patagonia, columbia sportswear, jack wolfskin, quiksilver, billabong, rip curl,
oakley, ray ban, rayban, hollister, abercrombie, tommy hilfiger, hilfiger, calvin klein, ralph lauren,
polo ralph lauren, lacoste, hugo boss, boss orange, armani, emporio armani, versace, gucci, prada,
louis vuitton, chanel, dior, fendi, balenciaga, burberry, givenchy, moncler, stone island, off white, supreme,
stussy, bape, a bathing ape, carhartt, dickies, levis, levi strauss, wrangler, g star, tom tailor, s oliver,
h&m, primark, uniqlo, mango jeans, superdry, timberland, dr martens, birkenstock, crocs, ugg, skechers, rolex,
swatch, tag heuer, cartier, tiffany, swarovski, michael kors, kate spade, victoria s secret,
champion sportswear, kappa sportswear, apple inc, iphone, ipad, macbook, samsung, google, youtube, facebook,
instagram, whatsapp, tiktok, snapchat, twitter, microsoft, windows logo, xbox, playstation, nintendo, sony,
intel, nvidia, amd, huawei, xiaomi, netflix, spotify, disney plus, amazon prime, ebay, paypal, visa card,
mastercard, american express, airbnb, tesla motors, openai, chatgpt, coca cola, coke, pepsi, fanta, sprite,
red bull, redbull, monster energy, rivella, ovomaltine, ovo, nestle, nespresso, starbucks, mcdonalds,
burger king, kfc, subway sandwich, pizza hut, dominos, heineken, carlsberg, budweiser, corona extra,
jagermeister, jack daniels, absolut vodka, smirnoff, bacardi, captain morgan, johnnie walker, haribo, milka,
toblerone, lindt, nutella, ferrero, oreo, m&m, mms, pringles, kelloggs, chupa chups, ricola, migros, coop,
aldi, lidl, ikea, lego, playmobil, barbie, hot wheels, nerf, hasbro, mattel, ferrari, lamborghini, porsche,
bmw, mercedes, mercedes benz, audi, volkswagen, vw logo, opel, ford mustang, mustang logo, chevrolet, toyota,
honda, yamaha, kawasaki, suzuki, ducati, harley davidson, vespa, peugeot, renault, citroen, fiat, alfa romeo,
maserati, bugatti, bentley, rolls royce, aston martin, mclaren, land rover, range rover, jeep, volvo, skoda,
cupra, mini cooper, shell logo, esso, michelin, pirelli, goodyear, bosch, siemens, philips, nikon, gopro, dji,
swiss airlines, swiss air, lufthansa, ryanair, easyjet, sbb, post logo, swisscom, sunrise, salt mobile, ubs,
credit suisse, raiffeisen, postfinance, victorinox, swiss army, on running, on cloud, kambly, rado, tissot,
longines, breitling, hublot, patek philippe, audemars piguet, iwc, chopard, mondaine, fc bayern, olympia,
olympische ringe, olympics, fifa, uefa, champions league, world cup logo, nba, nfl, nhl, mlb, mls, ufc, wwe,
formula 1, formel 1, f1 logo, moto gp, tour de france, wimbledon, roland garros, us open, super bowl,
euro 2024, euro 2028, wm logo, em logo, kinder schokolade, kinder bueno, kinder surprise, uber eats,
freitag tasche, zweifel chips, emmi caffe latte
`;

const VEREINE = `
fc basel, fcb, bsc young boys, young boys, yb bern, fc zurich, fcz, grasshoppers, grasshopper club, gc zurich,
fc luzern, fc st gallen, servette, fc sion, fc lugano, fc thun, fc winterthur, lausanne sport, yverdon sport,
fc aarau, neuchatel xamax, sc bern, zsc lions, zsc, ev zug, hc davos, hc lugano, fribourg gotteron, gotteron,
genf servette, lakers, scl tigers, ehc biel, hc ambri piotta, ambri, ehc kloten, lausanne hc,
fc bayern munchen, bayern munchen, borussia dortmund, bvb, schalke, fc schalke 04, rb leipzig,
bayer leverkusen, vfb stuttgart, eintracht frankfurt, hamburger sv, hsv, werder bremen,
borussia monchengladbach, fc koln, union berlin, hertha bsc, sc freiburg, real madrid, fc barcelona, barca,
atletico madrid, sevilla fc, valencia cf, manchester united, man united, manchester city, man city,
liverpool fc, chelsea fc, arsenal fc, tottenham, tottenham hotspur, newcastle united, aston villa, west ham,
everton fc, juventus, juve, ac milan, inter mailand, inter milan, as roma, ss lazio, ssc napoli, fiorentina,
atalanta, paris saint germain, psg, olympique marseille, olympique lyon, as monaco, ajax amsterdam,
psv eindhoven, feyenoord, benfica, fc porto, sporting lissabon, galatasaray, fenerbahce, besiktas,
celtic glasgow, rangers fc, rapid wien, rb salzburg, red bull salzburg, boca juniors, river plate, flamengo,
santos fc, la galaxy, inter miami, new york yankees, yankees, boston red sox, la lakers, los angeles lakers,
chicago bulls, golden state warriors, boston celtics, miami heat, new england patriots, dallas cowboys,
green bay packers, kansas city chiefs, pittsburgh steelers, san francisco 49ers, chicago blackhawks,
new york rangers, toronto maple leafs, montreal canadiens, team usa logo
`;

const FIGUREN = `
mickey mouse, micky maus, minnie mouse, minnie maus, donald duck, daisy duck, goofy, pluto disney,
dagobert duck, tick trick track, disney, pixar, dreamworks, marvel, dc comics, warner bros, looney tunes,
bugs bunny, tweety, taz, road runner, tom und jerry, tom and jerry, scooby doo, simpsons, homer simpson,
bart simpson, south park, family guy, futurama, spongebob, patrick star, paw patrol, peppa wutz, peppa pig,
bluey, frozen, eiskonigin, elsa und anna, olaf schneemann, lion king, konig der lowen, simba, toy story,
buzz lightyear, woody toy story, cars lightning mcqueen, lightning mcqueen, cars film, findet nemo,
nemo und dorie, dory, monster ag, minions, minion, ich einfach unverbesserlich, shrek, kung fu panda,
madagascar film, ice age film, encanto, moana, vaiana, rapunzel disney, arielle, ariel disney,
cinderella disney, aladdin, stitch, lilo und stitch, lilo & stitch, winnie puuh, winnie pooh, winnie the pooh,
tigger, bambi, dumbo, pinocchio disney, schneewittchen disney, star wars, darth vader, yoda, baby yoda, grogu,
mandalorian, stormtrooper, luke skywalker, chewbacca, r2d2, c3po, jedi, lichtschwert, harry potter, hogwarts,
gryffindor, slytherin, hufflepuff, ravenclaw, dumbledore, voldemort, herr der ringe, lord of the rings,
gandalf, frodo, gollum, hobbit, game of thrones, star trek, spock, jurassic park, james bond, 007,
indiana jones, ghostbusters, transformers, optimus prime, bumblebee transformers, teenage mutant ninja turtles,
ninja turtles, power rangers, avengers, spiderman, spider man, iron man, ironman, captain america, hulk marvel,
thor marvel, black panther, black widow, hawkeye, ant man, doctor strange, deadpool, wolverine, x men,
guardians of the galaxy, groot, rocket raccoon, thanos, venom, batman, superman, wonder woman, aquaman,
the flash, green lantern, joker dc, harley quinn, catwoman, robin dc, gotham, justice league, pokemon, pikachu,
glumanda, charmander, bisasam, bulbasaur, schiggy, squirtle, evoli, eevee, mewtu, mewtwo, ash ketchum,
super mario, mario kart, luigi nintendo, yoshi, bowser, princess peach, donkey kong, zelda, link zelda, kirby,
sonic the hedgehog, sonic sega, pac man, pacman, tetris, minecraft, creeper minecraft, steve minecraft,
fortnite, roblox, among us, call of duty, gta, grand theft auto, league of legends, overwatch,
world of warcraft, assassins creed, fifa game, ea sports, angry birds, candy crush, hello kitty, sanrio,
kuromi, my melody, sailor moon, dragon ball, goku, vegeta, naruto, sasuke, one piece, luffy, attack on titan,
demon slayer, my hero academia, jujutsu kaisen, studio ghibli, totoro, chihiro, spirited away, garfield,
snoopy, peanuts comic, charlie brown, tim und struppi, tintin, asterix, obelix, lucky luke, die schlumpfe,
schlumpf, smurfs, biene maja, heidi zeichentrick, pumuckl, sendung mit der maus, die maus wdr, sesamstrasse,
sesame street, kermit, miss piggy, muppets, krumelmonster, cookie monster, elmo, barbapapa, teletubbies,
pippi langstrumpf, wednesday addams, squid game, stranger things, the witcher, breaking bad, peaky blinders,
lacoste krokodil, nike swoosh, swoosh, adidas streifen, jumpman
`;

const PERSONEN = `
lionel messi, messi, cristiano ronaldo, ronaldo, cr7, neymar, kylian mbappe, mbappe, erling haaland, haaland,
harry kane, mohamed salah, robert lewandowski, lewandowski, kevin de bruyne, luka modric, jude bellingham,
lamine yamal, vinicius junior, zinedine zidane, zidane, diego maradona, maradona, pele, david beckham, beckham,
zlatan ibrahimovic, zlatan, granit xhaka, xhaka, yann sommer, xherdan shaqiri, shaqiri, manuel akanji,
breel embolo, roger federer, federer, rafael nadal, nadal, novak djokovic, djokovic, serena williams,
carlos alcaraz, stan wawrinka, wawrinka, belinda bencic, marco odermatt, odermatt, lara gut, michelle gisin,
wendy holdener, nino schurter, fabian cancellara, nino niederreiter, roman josi, nico hischier, michael jordan,
lebron james, kobe bryant, stephen curry, shaquille oneal, tom brady, usain bolt, muhammad ali, mike tyson,
conor mcgregor, lewis hamilton, max verstappen, michael schumacher, sebastian vettel, valentino rossi,
tiger woods, taylor swift, beyonce, rihanna, eminem, kanye west, jay z, ed sheeran, billie eilish,
ariana grande, justin bieber, lady gaga, michael jackson, elvis presley, elvis, freddie mercury, queen band,
the beatles, beatles, rolling stones, ac dc, acdc, metallica, iron maiden, nirvana, kiss band, rammstein,
guns n roses, pink floyd, led zeppelin, bob marley, david bowie, prince musiker, coldplay, imagine dragons,
bts, blackpink, travis scott, snoop dogg, tupac, 2pac, biggie, shakira, helene fischer, dj bobo, gotthard band,
patent ochsner, bligg, stress rapper, luca hanni, marius bear, elon musk, donald trump, joe biden,
barack obama, wladimir putin, putin, selenskyj, zelensky, king charles, queen elizabeth, pope francis,
albert einstein, marilyn monroe, audrey hepburn, james dean, bruce lee, jackie chan, arnold schwarzenegger,
schwarzenegger, sylvester stallone, tom cruise, brad pitt, angelina jolie, leonardo dicaprio, johnny depp,
keanu reeves, will smith, dwayne johnson, the rock, scarlett johansson, jennifer lopez, kim kardashian,
kardashian, mrbeast, mr beast, pewdiepie, montanablack, papaplatte, kevin hart, jim carrey, charlie chaplin,
mr bean, rowan atkinson
`;

const MEHRDEUTIG = `
apple, puma, jaguar, shell, dove, mars, corona, amazon, monster, fox, visa, subway, jordan, vans, converse,
champion, kappa, diesel, guess, mango, joker, hulk, thor, pluto, nemo, cars, frozen, avatar, alien, predator,
matrix, titanic, rocky, rambo, terminator, gremlins, batmobil, bambi, olaf, simba, woody, ariel, elsa, sonic,
mario, luigi, creeper, ovo, migros, crocs, omega, pandora, hermes, esprit, hummel, salomon, mammut, tesla,
canon, emirates, madonna, drake, valentino, zara, harley
`;

const KONTEXT = /^(logo|logos|marke|marken|markenlogo|brand|brands|schriftzug|emblem|zeichen|symbol|wappen|trikot|trikots|label|sneaker|sneakers|schuh|schuhe|bier|auto|autos|film|filme|comic|comics|serie|figur|figuren|held|superheld|superhelden|team|club|klub|verein|band|game|spiel)$/;

// Buchstaben 1:1 vereinfachen (gleiche Länge, damit die Fundstellen im Originaltext passen)
function einfach(s) {
  let o = '';
  for (const ch of String(s)) {
    const c = ch.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    o += c.length === 1 ? (c === 'ß' ? 's' : c) : ch.length === 1 ? 'x' : '';
    if (ch.length === 2) o += 'x'; // Emoji o. ä. (2 Zeichen lang) – Länge halten
  }
  return o;
}
const liste = (s) => [...new Set(s.split(/[,\n]/).map((w) => einfach(w.trim())).filter(Boolean))];
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Wörter dürfen mit Leerzeichen, Bindestrich, Punkt oder ohne Trennung geschrieben sein ("coca-cola", "cocacola")
const muster = (w) => w.split(/[\s'’-]+/).map(esc).join("[\\s.'’-]*");
const regex = (wörter) => new RegExp(`(^|[^a-z0-9])(${wörter.sort((a, b) => b.length - a.length).map(muster).join('|')})(?:s|es)?(?=$|[^a-z0-9])`, 'g');

const SICHER = regex([...liste(MARKEN), ...liste(VEREINE), ...liste(FIGUREN), ...liste(PERSONEN)]);
const UNSICHER = regex(liste(MEHRDEUTIG));

function treffer(text) {
  const t = einfach(text);
  const out = [];
  for (const m of t.matchAll(SICHER)) out.push([m.index + m[1].length, m.index + m[0].length]);
  for (const m of t.matchAll(UNSICHER)) {
    const a = m.index + m[1].length;
    const b = m.index + m[0].length;
    const vor = t.slice(0, a).split(/[^a-z0-9]+/).filter(Boolean).slice(-3);
    const nach = t.slice(b).split(/[^a-z0-9]+/).filter(Boolean).slice(0, 3);
    if ([...vor, ...nach].some((w) => KONTEXT.test(w))) out.push([a, b]);
  }
  for (const m of t.matchAll(/[®™©℠]/g)) out.push([m.index, m.index + 1]);
  return out.sort((x, y) => x[0] - y[0]);
}

// Gibt den bereinigten Wunsch und die entfernten Namen zurück.
export function schutzFilter(text) {
  const src = String(text || '');
  const spans = treffer(src);
  if (!spans.length) return { text: src, entfernt: [] };
  const entfernt = [];
  let out = '';
  let pos = 0;
  for (const [a, b] of spans) {
    if (a < pos) continue;
    out += src.slice(pos, a);
    const name = src.slice(a, b).trim();
    if (name && !/^[®™©℠]$/.test(name) && !entfernt.some((e) => e.toLowerCase() === name.toLowerCase())) entfernt.push(name);
    pos = b;
  }
  out += src.slice(pos);
  out = out
    .replace(/(^|\s)-(?=[A-Za-zÄÖÜäöü])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/(["„“'])\s*\1/g, '')
    .trim();
  return { text: out, entfernt };
}

// Regel für jeden KI-Aufruf (kostet nichts extra: steht im selben Auftrag)
export const KI_SCHUTZREGEL = `
RECHTE – STRENG EINHALTEN: Zeichne KEINE geschützten Inhalte: keine Marken, Markennamen, Firmenlogos oder Markenzeichen (z. B. Sportmarken, Autos, Getränke, Technik), keine Vereins-, Liga-, Verbands- oder Turnierwappen und -logos, keine Figuren aus Filmen, Serien, Comics, Zeichentrick, Anime oder Videospielen, keine Abbilder oder Namen berühmter Personen, keine bekannten Kunstwerke oder Fotos, keine ®/™/©-Zeichen.
Das gilt auch, wenn so etwas im Wunsch steht oder auf einem mitgeschickten Foto zu sehen ist: Lass es dann weg und gestalte an dieser Stelle ein eigenes, neutrales Motiv im gewünschten Stil und den gewünschten Farben. Eigene Texte des Kunden (Vornamen, Nummern, Orte, eigene Vereins- oder Firmennamen) sind erlaubt.`;

// Steht am Schluss des Auftrags, damit die KI es nicht überliest
export const FIGUREN_REGEL = `
NUR ERFUNDENE FIGUREN – PFLICHT: Jede neue Figur (Mensch, Anime, Manga, Comic, Fantasie, Maskottchen) ist frei von dir erfunden. Entwirf für jede ein eigenes Gesicht, eine eigene Frisur, eigene Kleidung und eigenes Zubehör. Übernimm von keiner bekannten Figur Frisur, Hut, Stirnband, Augenbinde, Narben, Gesichtszeichen, Uniform, Muster der Kleidung, Waffe oder typische Pose. Nimm schlichte, selbst ausgedachte Alltags- oder Fantasiekleidung ohne Abzeichen.
PRÜFE VOR DEM ABGEBEN jede Figur einzeln: Würde ein Fan sie einer bekannten Serie, einem Film oder einem Spiel zuordnen? Dann zeichne Frisur, Kleidung und Zubehör ganz anders. Personen auf einem Foto des Kunden sind davon nicht betroffen.`;
// Nur Aufträge mit Figuren brauchen die Regel
export const mitFiguren = (text) => /figur|anime|manga|comic|cartoon|charakter|character|held|krieger|ninja|samurai|ritter|prinz|mädchen|junge[nrs]?\b|frau|mann|männer|mensch|person|zauber|hexe|pirat|roboter|maskottchen|chibi|elf|dämon|kämpfer|gesicht|monster/i.test(text || '');
