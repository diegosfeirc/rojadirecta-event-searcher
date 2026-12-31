import { sportSchema, type SportsEvent } from "../../src/domain/SportsEvent.ts";
import { parseSourceTime } from "../../src/time/parseSourceTime.ts";
import { buildEvent } from "./domainFixtures.ts";

/**
 * What two real sites listed, typos included, to test the names with real cases:
 * `start | sport | league | names`, one event per line and without repeating any.
 */

/** Seven copies of Rojadirecta in the Internet Archive, from 2026-11-22 to 2026-12-12. In the time of Madrid. */
const ROJADIRECTA = `
2026-11-22T18:00 | tennis | ATP Finals Turin | A. Zverev - C. Alcaraz
2026-11-22T18:30 | football | Belgium Pro League | Anderlecht - Leuven
2026-11-22T18:30 | football | Spain Primera Division | Osasuna - Malaga
2026-11-22T18:30 | football | Greece Super League | PAOK - Kifisia
2026-11-22T18:30 | football | Hungary NB I | Honved - Paks
2026-11-22T18:30 | football | Spain LaLiga2 | Girona - Eibar
2026-11-22T18:30 | ice-hockey | NHL | Hurricanes - Rangers
2026-11-22T19:00 | american-football | NFL | NFL Redzone
2026-11-22T19:00 | american-football | NFL | Bears - Saints
2026-11-22T19:00 | american-football | NFL | Bills - Dolphins
2026-11-22T19:00 | american-football | NFL | Chiefs - Cardinals
2026-11-22T19:00 | american-football | NFL | Cowboys - Titans
2026-11-22T19:00 | american-football | NFL | Eagles - Steelers
2026-11-22T19:00 | american-football | NFL | Lions - Buccaneers
2026-11-22T19:00 | american-football | NFL | Panthers - Ravens
2026-11-22T19:00 | basketball | France LNB | Asvel - JL Bourg
2026-11-22T19:00 | football | Spain Liga F femenina | FC Barcelona - Athletic Club
2026-11-22T19:00 | football | Taca de Portugal | Estrela - Portimonense
2026-11-22T19:15 | football | Belgium Pro League | Lommel - St. Liege
2026-11-22T19:30 | football | Poland 2 Liga | Zawisza - Podhale Nowy Targ
2026-11-22T20:00 | football | Argentina Liga Profesional | Rosario Central - Gimnasia Mendoza
2026-11-22T20:00 | football | Brazil Paulista sub20 Final | Corinthians - Palmeiras
2026-11-22T20:00 | football | Brazil Série A | Athletico-PR - Remo
2026-11-22T20:00 | football | Brazil Série B | Criciúma - Fortaleza
2026-11-22T20:30 | football | Taca de Portugal | Leiria - Leca
2026-11-22T20:45 | football | France Ligue 1 | Marseille - Le Mans
2026-11-22T20:45 | football | Italy Serie A | Atalanta - Inter
2026-11-22T21:00 | football | Spain Primera Division | Getafe - Atl. Madrid
2026-11-22T21:00 | basketball | Brazil NBB | Mogi - Paulistano
2026-11-22T21:00 | football | Peru, Liga 1 | Sport Huancayo - Universitario
2026-11-22T21:30 | basketball | NBA | Hawks - Pistons
2026-11-22T21:30 | basketball | NCAA | Virginia Tech - Oklahoma State
2026-11-22T21:45 | football | Taca de Portugal | Sport Clube - Benfica
2026-11-22T21:45 | football | Taça de Portugal | Torreense - Benfica
2026-11-22T22:00 | football | Chile Primera Division | Colo Colo - U. Catolica
2026-11-22T22:00 | football | MLS | Nashville - Cincinnati
2026-11-22T22:05 | american-football | NFL | Chargers - Jets
2026-11-22T22:25 | american-football | NFL | Broncos - Raiders
2026-11-22T22:25 | american-football | NFL | Giants - Jaguars
2026-11-22T22:30 | football | Brazil Série B | Atlético GO - Vila Nova FC
2026-11-22T23:00 | cricket | 1st Test Day 5 | India - New Zealand
2026-11-22T23:00 | football | Argentina Superliga | River Plate - Lanus
2026-11-23T00:00 | basketball | NBA | Heat - Thunder
2026-11-23T00:07 | football | Liga MX | Guadalajara - Cruz Azul
2026-11-23T00:30 | football | Chile Primera Division | Limache - La Serena
2026-11-23T00:30 | football | MLS | Chicago Fire - Charlotte
2026-11-23T01:00 | basketball | NBA | Bulls - Nuggets
2026-11-23T01:00 | basketball | NBA | Jazz - Mavericks
2026-11-23T01:00 | basketball | NBA | Wizards - Magic
2026-11-23T01:00 | ice-hockey | NHL | Blues - Oilers
2026-11-23T01:00 | ice-hockey | NHL | Pens - Stars
2026-11-23T02:00 | football | Liga MX | Queretaro - Necaxa
2026-11-23T02:00 | basketball | NBA | Knicks - Pacers
2026-11-23T02:00 | ice-hockey | NHL | Canucks - Blackhawks
2026-11-23T02:20 | american-football | NFL | 49ers - Vikings
2026-11-23T02:30 | football | MLS | Whitecaps - Real Salt Lake
2026-11-23T02:30 | basketball | NBA | Warriors - Celtics
2026-11-27T16:00 | tennis | Davis Cup | Italy - Czech Republic
2026-11-27T16:20 | tennis | Davis Cup | L. Musetti - J. Mensik
2026-11-27T16:30 | football | Qatar QSL | Lusail - Al Arabi
2026-11-27T16:30 | football | Romania Liga 1 | U. Cluj - Sepsi
2026-11-27T17:00 | handball | European Cup | Ramat Hasharon - PAOK
2026-11-27T17:00 | football | FIFA U17 World Cup | Romania - Cameroon
2026-11-27T17:00 | football | FIFA U17 World Cup | Venezuela - Mexico
2026-11-27T17:00 | football | Italy Primavera 1 | Atalanta - Monza
2026-11-27T17:00 | football | Serbia Superliga | IMT Novi Beograd - Macva Sabac
2026-11-27T17:40 | rugby | Nations Championship | Fiji - Italy
2026-11-27T18:00 | motorsport | Formula 1 | F1 GP Qatar Practice 2
2026-11-27T18:00 | football | Czech Chance Liga | Artis - Slovacko
2026-11-27T18:00 | football | Poland Ekstraklasa | Rakow - Piast
2026-11-27T18:00 | football | Turkish Super Lig | Alanyaspor - Konyaspor
2026-11-27T18:00 | football | Poland 1 Liga | Warta Poznan - Pogon Siedlce
2026-11-27T18:00 | football | Poland 2 Liga | Tychy - Chojniczanka
2026-11-27T18:00 | football | Turkey 1. Lig | Sariyer - Istanbulspor AS
2026-11-27T18:30 | football | German 2 Bundesliga | Bochum - Darmstadt
2026-11-27T18:30 | football | German 2 Bundesliga | Heidenheim - Nurnberg
2026-11-27T18:30 | basketball | World Cup Europe Q | Latvia - Germany
2026-11-27T19:00 | volleyball | Greece Volley League | AONS Milon - Panathinaikos
2026-11-27T19:00 | basketball | World Cup Q | Sweden - Hungary
2026-11-27T19:00 | football | Germany 3. Liga | Hansa Rostock - TSV Havelse
2026-11-27T19:00 | football | Germany Regionalliga Bayern | Munich 1860 - Schweinfurt
2026-11-27T19:00 | ice-hockey | NHL | Bruins - Leafs
2026-11-27T19:00 | ice-hockey | NHL | Devils - Flames
2026-11-27T19:00 | ice-hockey | Poland League | Zaglebie Sosnowiec - Katowice
2026-11-27T20:00 | football | Netherlands Eredivisie | Groningen - Willem II
2026-11-27T20:30 | football | German Bundesliga | Werder Bremen - B. M'gladbach
2026-11-27T20:30 | football | Poland Ekstraklasa | Gornik - Plock
2026-11-27T20:45 | football | Belgium Pro League | Leuven - Kotrijk
2026-11-27T20:45 | football | France Ligue 1 | Brest - Paris
2026-11-27T20:45 | football | Italy Serie A | Venezia - Bologna
2026-11-27T21:00 | american-football | NFL | Steelers - Broncos
2026-11-27T21:00 | football | English Championship | Southampton - Middlesbrough
2026-11-27T21:00 | football | English Premier League | Nottingham - Chelsea
2026-11-27T21:00 | football | Spain Primera Division | Levante - Racing
2026-11-27T21:00 | ice-hockey | NHL | Flyers - Canucks
2026-11-27T21:00 | ice-hockey | NHL | Lightning - Senators
2026-11-27T21:15 | football | Portugal Primeira Liga | Maritimo - Nacional
2026-11-28T00:35 | football | Colombia Primera Division | Cali - Bucaramanga
2026-11-28T01:00 | basketball | NBA | Knicks - Heat
2026-11-28T01:30 | basketball | NBA | Pacers - 76ers
2026-11-28T01:30 | basketball | NBA | Pistons - Bucks
2026-11-28T01:30 | basketball | NBA | Raptors - Nets
2026-11-28T01:30 | ice-hockey | NHL | Islanders - Jets
2026-11-28T02:00 | football | MLS | Columbus Crew - Inter Miami
2026-11-28T02:00 | basketball | NBA | Celtics - Hawks
2026-11-28T02:00 | ice-hockey | NHL | Oilers - Kraken
2026-11-28T02:30 | basketball | NBA | Timberwolves - Grizzlies
2026-11-28T02:40 | football | Colombia Primera Division | Millonarios - America de Cali
2026-11-28T03:00 | basketball | NBA | Suns - Mavericks
2026-11-28T03:30 | basketball | NBA | Blazers - Warriors
2026-11-28T03:30 | basketball | NBA | Clippers - Pelicans
2026-11-28T03:30 | basketball | NBA | Jazz - Nuggets
2026-11-28T03:30 | basketball | NBA | Spurs - Lakers
2026-11-28T04:00 | football | MLS | Real Salt Lake - Vancouver Whitecaps
2026-11-28T10:50 | motorsport | MotoGP | Moto3 Moto2 Moto GP Qualifying
2026-11-28T11:30 | football | Estonia Meistriliiga | Kuressaare - Viimsi JK
2026-11-28T12:00 | football | Women's Baltic Tournament semifinal | Latvia - Lithuania
2026-11-28T12:00 | tennis | Davis Cup | C. Norrie - R. Jodar
2026-11-28T12:00 | tennis | Davis Cup | Great Britain - Spain
2026-11-28T12:15 | football | Uzbekistan Super League | Qizilqum - Pakhtakor
2026-11-28T12:45 | football | Iran Persian Gulf Pro League | Tractor - Zob Ahan
2026-11-28T13:00 | football | German 2 Bundesliga | Dresden - St. Pauli
2026-11-28T13:00 | football | German 2 Bundesliga | Hertha - Karlsruher
2026-11-28T13:00 | football | German 2 Bundesliga | Kiel - Kaiserslautern
2026-11-28T13:00 | football | Indonesia Championship | Sumsel United - Persiraja Aceh
2026-11-28T13:00 | football | Italy Primavera 1 U20 | Juventus - Verona
2026-11-28T13:15 | football | Saudi Professional League | Al Hazem - Al Nassr
2026-11-28T13:30 | football | English Championship | Blackburn - Charlton
2026-11-28T13:30 | basketball | Turkey TBL | Goztepe - Yalova Harem Spor
2026-11-28T13:30 | football | Azerbaijan Premier League | Turan Tovuz - Kapaz
2026-11-28T13:30 | football | English Championship | Preston North End - Norwich
2026-11-28T13:30 | football | Hungary NB I | Vasas - Honved
2026-11-28T13:45 | football | Greece Super League 2 | Marko - PAOK B
2026-11-28T14:00 | rugby | National Championship | Wales - Japan
2026-11-28T14:00 | football | Turkish Super Lig | Samsunspor - Genclerbirligi
2026-11-28T14:00 | basketball | Hungary Women's NB I A | Sopron - DVTK
2026-11-28T14:00 | football | German Bundesliga 3 | Wurzburger - Dusseldorf
2026-11-28T14:00 | football | Germany 3. Liga | Saarbrucken - Alemannia Aachen
2026-11-28T14:00 | football | Germany Regionalliga Nordost | Lokomotive Leipzig - Luckenwalde
2026-11-28T14:00 | football | Qatar QSL | Al Wakrah - Al Sadd
2026-11-28T14:00 | football | Serbia Super Liga | Radnik - Vojvodina
2026-11-28T14:00 | football | Spanish Primera Division | Betis - Rayo Vallecano
2026-11-28T14:30 | other | Netherlands Hoofdklasse | Kampong - Den Bosch
2026-11-28T14:30 | football | Russia Premier League | CSKA Moscow - Zenit
2026-11-28T14:30 | football | South Africa Premiership | AmaZulu - Milford FC
2026-11-28T14:45 | football | Poland Ekstraklasa | Widzew Lodz - Zaglebie
2026-11-28T14:45 | football | Iran Persian Gulf Pro League | Esteghlal F.C. - Sanat Naft
2026-11-28T15:00 | motorsport | MotoGP | MotoGP Tissot Sprint
2026-11-28T15:00 | football | Czech Chance Liga | Teplice - Liberec
2026-11-28T15:00 | football | Italy Serie A | Frosinone - Parma
2026-11-28T15:00 | football | Italy Primavera 1 U20 | Genoa - Cesena
2026-11-28T15:00 | football | Italy Primavera 1 U20 | Parma - Como
2026-11-28T15:00 | football | Jordan Premier League | Al Arabi Irbid - Al Faisaly Amman
2026-11-28T15:00 | football | Women's World Cup Qualification | Chinese Taipei - South Africa
2026-11-28T15:00 | ice-hockey | Czechia Maxa liga | Slavia Prague - Vsetin
2026-11-28T15:15 | football | UAE League | Al Wasl - Al Dhafra
2026-11-28T15:20 | football | Saudi Professional League | Al Ittifaq - Al Hilal
2026-11-28T15:30 | motorsport | Formula 1 | F1 GP Qatar Practice 3
2026-11-28T15:30 | football | German Bundesliga | Konferenz
2026-11-28T15:30 | football | Poland 1 Liga | Multi1Liga
2026-11-28T15:30 | football | German Bundesliga | Hamburger - Bayern Munich
2026-11-28T15:30 | football | German Bundesliga | Koln - Elverberg
2026-11-28T15:30 | football | German Bundesliga | Mainz - Union Berlin
2026-11-28T15:30 | football | Austria 2. Liga | Admira - Liefering
2026-11-28T15:30 | football | Austria 2. Liga | Amstetten - St. Polten
2026-11-28T15:30 | football | Austria 2. Liga | ASK Voitsberg - YV Austria Wien
2026-11-28T15:30 | football | Austria 2. Liga | Bregenz - A. Salzburg
2026-11-28T15:30 | football | Austria 2. Liga | SK Rapid II - KSV Kapfenberg
2026-11-28T15:30 | football | German Bundesliga | Paderborn - Schalke
2026-11-28T15:30 | football | Germany Bundesliga | FC Koln - Elversberg
2026-11-28T15:30 | football | Poland 1 Liga | Odra Opole - Polonia Warszawa
2026-11-28T15:30 | football | Poland 1 Liga | Podbeskidzie - Grodzisk M.
2026-11-28T15:30 | football | Poland 1 Liga | Termalica B-B. - S. Rzeszow
2026-11-28T16:00 | other | Hungary OB I | BVSC-Manna ABC - Vasas
2026-11-28T16:00 | handball | European Cup | PAOK - Ramat Hasharon
2026-11-28T16:00 | football | Belgium Pro League | Westerlo - RAAL
2026-11-28T16:00 | football | English Championship | West Brom - Bristol City
2026-11-28T16:00 | football | English Premier League | Leeds - Coventry
2026-11-28T16:00 | football | English Premier League | Manchester United - Brentford
2026-11-28T16:00 | football | English Championship | Millwall - Burnley
2026-11-28T16:00 | football | Germany Regionalliga Nordost | Hallescher - Greifswald
2026-11-28T16:00 | football | Greece Super League | Iraklis Saloniki - Panaitolikos
2026-11-28T16:00 | football | Greece Super League | Volos - Asteras Tripolis
2026-11-28T16:00 | football | Spain 2ª RFEF G2 | Calamocha - Olot
2026-11-28T16:00 | football | Spain 2ª RFEF G2 | Ebro - Espanyol B
2026-11-28T16:15 | football | Spain Primera Division | Malaga - Athletic
2026-11-28T16:30 | football | Netherlands Eredivisie | Excelsior - Willem II
2026-11-28T16:30 | football | Portugal Primeira Liga | Arouca - Rio Ave
2026-11-28T16:30 | football | Portugal Primeira Liga | Moreirense - Santa Clara
2026-11-28T16:30 | football | Germany 3. Liga | Grossaspach - Duisburg
2026-11-28T16:30 | football | Netherlands Eredivisie | Excelsior - Telstar
2026-11-28T16:30 | football | Qatar QSL | Al Ahli Doha - Al Duhail
2026-11-28T16:45 | basketball | Spain Liga Femenina | Leganes - Celta
2026-11-28T16:45 | football | Hungary NB I | MTK Budapest - Ujpest
2026-11-28T17:00 | rugby | National Championship | England - New Zealand
2026-11-28T17:00 | handball | Women's Friendly Match | Romania - Poland
2026-11-28T17:00 | football | Turkish Super Lig | Gaziantep - Amedspor
2026-11-28T17:00 | basketball | Turkey Women's KBSL | Galatasaray - Fenerbahce
2026-11-28T17:00 | football | Morocco Botola Pro | COD Meknes - Renaissance Zemamra
2026-11-28T17:00 | football | Poland 1 Liga | Arka Gdynia - Ruch Chorzow
2026-11-28T17:15 | football | France Ligue 1 | Angers - Lens
2026-11-28T17:30 | football | Poland Ekstraklasa | Slask - Katowice
2026-11-28T17:30 | football | Women's Baltic Tournament semifinal | Faroe Islands - Estonia
2026-11-28T18:00 | boxing | Boxing | Agit Kabayel - Nelson Hysa
2026-11-28T18:00 | american-football | NCAA | Central Michigan - Ball State
2026-11-28T18:00 | american-football | NCAA | Notre Dame - Syracuse
2026-11-28T18:00 | football | Czech Chance Liga | Hradec - Bohemians
2026-11-28T18:00 | football | Italy Serie A | Torino - Lazio
2026-11-28T18:00 | football | Switzerland Super League | Grasshopper - Basel
2026-11-28T18:00 | football | Women´s International Friendly | Spain - Chile
2026-11-28T18:15 | football | Belgium Pro League | Cercle Brugge - Mechelen
2026-11-28T18:15 | football | Wales Cymru Premier | Holywell - Llandudno
2026-11-28T18:30 | football | English Premier League | Ipswich - Aston Villa
2026-11-28T18:30 | football | German Bundesliga | Stuttgart - E. Frankfurt
2026-11-28T18:30 | football | MLS | Charlotte - Chicago Fire
2026-11-28T18:30 | football | Spain Primera Division | Elche - Atl. Madrid
2026-11-28T18:30 | football | Saudi Professional League | Al Ahli - Al Taawon
2026-11-28T18:45 | football | Netherlands Eredivisie | PSV - GA Eagles
2026-11-28T18:45 | football | Scottish Premiership | Motherwell - Hibernian
2026-11-28T19:00 | motorsport | Formula 1 | F1 GP Qatar Qualifying
2026-11-28T19:00 | football | Portugal Primeira Liga | Academico - Alverca
2026-11-28T19:00 | football | CONCACAF Women's Championship | Canada - Panama
2026-11-28T19:00 | football | Greece Super League | Kifisia - Kalamata
2026-11-28T20:15 | football | Poland Ekstraklasa | Wisla - Motor
2026-11-28T20:30 | football | German 2 Bundesliga | Osnabruck - Hannover
2026-11-28T20:30 | football | MLS | Houston Dynamo - SJ Earthquakes
2026-11-28T20:45 | football | France Ligue 1 | Multiplex
2026-11-28T20:45 | football | Belgium Pro League | Charleroi - Beveren
2026-11-28T20:45 | football | Belgium Pro League | Lommel - Waregem
2026-11-28T20:45 | football | France Ligue 1 | Le Havre - Strasbourg
2026-11-28T20:45 | football | France Ligue 1 | Le Mans - Lille
2026-11-28T20:45 | football | France Ligue 1 | Nice - Troyes
2026-11-28T20:45 | football | France Ligue 1 | Paris St. Germain - Lorient
2026-11-28T20:45 | football | Italy Serie A | Inter - Genoa
2026-11-28T21:00 | football | Copa Libertadores | Palmeiras - Estudiantes LP
2026-11-28T21:00 | football | Netherlands Eredivisie | Cambuur - Sparta
2026-11-28T21:00 | football | Spain Primera Division | Real Madrid - Alaves
2026-11-28T21:30 | football | Portugal Primeira Liga | Vitoria - Estrela
2026-11-28T22:00 | football | Chile Primera Division | Coquimbo - Limache
2026-11-28T22:00 | ice-hockey | NHL | Knights - Canadiens
2026-11-28T22:30 | football | MLS | Phidelphia Union - New England
2026-11-28T23:00 | basketball | NBA | NBA - Magic
2026-11-29T00:00 | basketball | NBA | Hornets - Nets
2026-11-29T00:30 | football | Chile Primera Division | Colo Colo - La Serena
2026-11-29T00:30 | football | MLS | Cincinnati - Nashville
2026-11-29T01:00 | ice-hockey | NHL | Devils - Jets
2026-11-29T01:00 | ice-hockey | NHL | Hurricanes - Senators
2026-11-29T01:00 | ice-hockey | NHL | Pens - Leafs
2026-11-29T01:00 | ice-hockey | NHL | Rangers - Flames
2026-11-29T01:30 | football | Colombia Primera Division | Santa Fe - Atl. Nacional
2026-11-29T02:00 | football | Liga MX | Atlas - Toluca
2026-11-29T02:00 | basketball | NBA | Bucks - Thunder
2026-11-29T02:00 | basketball | NBA | Bulls - Pacers
2026-11-29T02:30 | football | MLS | Los Angeles FC - St. Louis City
2026-11-29T02:30 | basketball | NBA | Rockets - 76ers
2026-11-29T03:00 | football | Argentina Superliga | Instituto - River Plate
2026-11-29T04:00 | ice-hockey | NHL | Kraken - Oilers
2026-11-29T04:10 | football | Liga MX | America - Monterrey
2026-11-29T04:30 | football | MLS | Portland Timbers - FC Dallas
2026-12-05T09:40 | football | Australia A League | Western Sydney - Perth Glory
2026-12-05T11:30 | motorsport | F1 GP Abu Dhabi | Free 3
2026-12-05T11:30 | football | Turkish Super Lig | Konyaspor - Gaziantep
2026-12-05T13:00 | football | German 2 Bundesliga | Kaiserslautern - Furth
2026-12-05T13:00 | football | German 2 Bundesliga | Karlsruher - Kiel
2026-12-05T13:00 | football | German 2 Bundesliga | Nurnberg - Bochum
2026-12-05T13:30 | football | English Championship | Bristol City - Swansea
2026-12-05T13:30 | football | English Premier League | Chelsea - Liverpool
2026-12-05T13:30 | football | Championship | Bolton Wanderers - Blackburn Rovers
2026-12-05T14:00 | football | Spain Primera Division | Racing - Dep. La Coruña
2026-12-05T14:00 | football | Turkish Super Lig | Amedspor - Alanyaspor
2026-12-05T14:00 | football | CAF African Champions League | Orlando Pirates - RSB Berkane
2026-12-05T14:00 | football | France Ligue 2 | Dunkerque - Red Star
2026-12-05T14:45 | football | Poland Ekstraklasa | Cracovia - Widzew Lodz
2026-12-05T15:00 | motorsport | F1 GP Abu Dhabi | Qualifying
2026-12-05T15:00 | football | Italy Serie A | Monza - Como
2026-12-05T15:30 | football | German Bundesliga | Augsburg - Koln
2026-12-05T15:30 | football | German Bundesliga | B. Leverkusen - B. M'gladbach
2026-12-05T15:30 | football | German Bundesliga | Freiburg - Hoffenheim
2026-12-05T15:30 | football | German Bundesliga | Leipzig - Mainz
2026-12-05T15:30 | football | German Bundesliga | Union Berlin - Hamburger
2026-12-05T16:00 | mma | UFC Fight Night | Preliminaries
2026-12-05T16:00 | football | English Championship | Wolves - Southampton
2026-12-05T16:00 | football | English FA Cup | Wigan - Barnsley
2026-12-05T16:00 | football | English Premier League | Aston Villa - Crystal Palace
2026-12-05T16:00 | football | English Premier League | Bournemouth - Hull
2026-12-05T16:00 | football | English Premier League | Leeds - Hull
2026-12-05T16:00 | football | English Premier League | Manchester United - Coventry
2026-12-05T16:00 | football | Scottish Premiership | Celtic - St. Johnstone
2026-12-05T16:00 | football | English Premier League | Simulcast
2026-12-05T16:00 | football | English Championship | Charlton - Birmingham City
2026-12-05T16:00 | football | English Premier League | Leeds - Ipswich
2026-12-05T16:15 | football | Spain Primera Division | Rayo Vallecano - Levante
2026-12-05T16:30 | football | Netherlands Eredivisie | Willem II - Feyenoord
2026-12-05T16:30 | football | Portugal Primeira Liga | Nacional - Benfica
2026-12-05T17:00 | football | Turkish Super Lig | Basaksehir - Fenerbahce
2026-12-05T17:00 | football | Denmark Superliga | AGF - Randers
2026-12-05T17:15 | football | France Ligue 1 | Lille - Auxerre
2026-12-05T17:30 | football | Poland Ekstraklasa | Motor - Lech Poznan
2026-12-05T18:00 | football | Italy Serie A | Frosinone - Inter
2026-12-05T18:00 | american-football | NCAA | Toledo - Buffalo
2026-12-05T18:00 | american-football | NCAA | Wake Forest - Miami
2026-12-05T18:00 | football | Czech First League | Spartak Prague - Mlada Boleslav
2026-12-05T18:00 | football | Switzerland Super League | Vaduz - Young Boys
2026-12-05T18:15 | football | English FA Cup | Dover - Leicester
2026-12-05T18:30 | football | English Premier League | Nottingham - Brighton
2026-12-05T18:30 | football | German Bundesliga | E. Frankfurt - Werder Bremen
2026-12-05T18:30 | football | Spain Primera Division | Villarreal - Real Sociedad
2026-12-05T18:30 | other | PGA Tour | Hero World Challenge Round 3
2026-12-05T18:30 | football | FIFA Women's World Cup Qualifying | England - Ukraine
2026-12-05T18:30 | football | Scottish Premiership | St. Mirren - Hearts
2026-12-05T18:45 | football | Netherlands Eredivisie | Sparta - NEC
2026-12-05T19:00 | mma | UFC Fight Night | Adesanya - Magomedov
2026-12-05T19:00 | football | Portugal Primeira Liga | Santa Clara - Porto
2026-12-05T19:00 | ice-hockey | NHL | Canadiens - Panthers
2026-12-05T19:00 | boxing | Boxing | Conah Walker - Alexis Rocha
2026-12-05T19:00 | ice-hockey | NHL | Red Wings - Bruins
2026-12-05T19:30 | football | Austria Bundesliga | Rapid Wien - LASK Linz
2026-12-05T20:00 | handball | Women's European Championship | Hungary - Slovenia
2026-12-05T20:00 | football | Netherlands Eredivisie | AZ Alkmaar - PSV
2026-12-05T20:15 | football | Poland Ekstraklasa | Katowice - Legia
2026-12-05T20:30 | football | German 2 Bundesliga | Hannover - Hertha
2026-12-05T20:30 | football | English FA Cup | Barrow - Kidderminster
2026-12-05T20:30 | football | Switzerland Super League | Zurich - Lugano
2026-12-05T20:45 | football | France Ligue 1 | Lens - Le Havre
2026-12-05T20:45 | football | France Ligue 1 | Monaco - Angers
2026-12-05T20:45 | football | France Ligue 1 | Paris - Le Mans
2026-12-05T20:45 | football | France Ligue 1 | Strasbourg - Lorient
2026-12-05T20:45 | football | Italy Serie A | Napoli - Lecce
2026-12-05T21:00 | football | English FA Cup | Barrow - Kidderminster
2026-12-05T21:00 | football | English Premier League | Brentford - Manchester City
2026-12-05T21:00 | football | Netherlands Eredivisie | Sittard - Zwolle
2026-12-05T21:00 | football | Spain Primera Division | Barcelona - Celta de Vigo
2026-12-05T21:00 | football | Women's Friendly Match | France - Morocco
2026-12-05T21:30 | football | Portugal Primeira Liga | Braga - Arouca
2026-12-05T21:30 | ice-hockey | NHL | Flames - Capitals
2026-12-05T22:00 | football | Chile Primera Division | La Serena - Audax
2026-12-05T22:00 | american-football | NCAA | Texas - Georgia
2026-12-05T22:45 | football | Colombia Primera Division | Cali - America
2026-12-06T00:30 | football | CONCACAF Women's Championship | Jamaica - Canada
2026-12-06T01:00 | ice-hockey | NHL | Hurricanes - Leafs
2026-12-06T01:00 | ice-hockey | NHL | Knights - Jets
2026-12-06T01:00 | ice-hockey | NHL | Senators - Lightning
2026-12-06T01:00 | boxing | Boxing | David Benavidez - Michal Cieslak
2026-12-06T01:00 | football | Colombia Primera Division | Bucaramanga - Millonarios
2026-12-06T01:00 | football | Colombia Primera Division | Cali - America de Cali
2026-12-06T01:00 | ice-hockey | NHL | Avalanche - Rangers
2026-12-06T01:00 | tennis | World Team Tennis | New York Empire - Toronto North
2026-12-06T01:15 | football | Colombia Primera Division | Bucaramanga - Millonarios
2026-12-06T01:30 | football | MLS | New England - Columbus Crew
2026-12-06T01:30 | basketball | NBA | Pistons - Celtics
2026-12-06T02:00 | american-football | NCAA | North Texas - UTSA
2026-12-06T02:00 | basketball | NCAA | Purude - Iowa State
2026-12-06T02:00 | ice-hockey | NHL | Flyers - Wild
2026-12-06T03:00 | football | Australia A League | Wellington Phoenix - Adelaide United
2026-12-06T04:00 | football | Liga MX | Cruz Azul - Toluca
2026-12-06T04:00 | basketball | NBA | Blazers - Grizzlies
2026-12-06T04:00 | ice-hockey | NHL | Canucks - Canucks
2026-12-06T08:15 | other | World Athletics Platinum Label Road Race | Maratón Valencia Trinidad Alfonso
2026-12-06T10:00 | motorsport | Formula 2 | Race
2026-12-06T12:15 | football | Netherlands Eredivisie | Heerenveen - Cambuur
2026-12-06T12:15 | football | Poland Ekstraklasa | Radomiak - Rakow
2026-12-06T12:30 | football | Italy Serie A | Genoa - Torino
2026-12-06T13:00 | football | English Championship | Burnley - Preston
2026-12-06T13:15 | football | English FA Cup | Salisbury - Blackpool
2026-12-06T13:30 | football | German 2 Bundesliga | Darmstadt - Braunschweig
2026-12-06T13:30 | football | German 2 Bundesliga | St. Pauli - Heidenheim
2026-12-06T13:30 | football | German 2 Bundesliga | Wolfsburg - Magdeburg
2026-12-06T14:00 | motorsport | F1 GP Abu Dhabi | Race
2026-12-06T14:00 | football | Spain Primera Division | Osasuna - Elche
2026-12-06T14:00 | football | Turkish Super Lig | Besiktas - Samsunspor
2026-12-06T14:00 | football | CAF African Champions League | Black Bulls Maputo - USM Alger
2026-12-06T14:30 | football | Netherlands Eredivisie | Ajax - Utrecht
2026-12-06T14:30 | football | Netherlands Eredivisie | GA Eagles - Twente
2026-12-06T14:45 | football | Poland Ekstraklasa | Pogon - Gornik
2026-12-06T15:00 | football | English Premier League | Everton - Fulham
2026-12-06T15:00 | football | English Premier League | Newcastle - Sunderland
2026-12-06T15:00 | football | France Ligue 1 | Troyes - Lyon
2026-12-06T15:00 | football | Italy Serie A | Lazio - Atalanta
2026-12-06T15:30 | football | German Bundesliga | Schalke 04 - B. Dortmund
2026-12-06T16:00 | football | Chile Primera Division | U. de Concepcion - U. Catolica
2026-12-06T16:15 | football | Spain Primera Division | Athletic - Real Madrid
2026-12-06T16:30 | football | Portugal Primeira Liga | Estrela - Gil Vicente
2026-12-06T16:30 | football | Portugal Primeira Liga | Rio Ave - Casa Pia
2026-12-06T16:45 | football | Netherlands Eredivisie | ADO Den Haag - Excelsior
2026-12-06T17:00 | football | Turkish Super Lig | Trabzonspor - Corum
2026-12-06T17:00 | football | CAF African Champions League | Kara - Al Ahly
2026-12-06T17:15 | football | France Ligue 1 | Rennes - Brest
2026-12-06T17:30 | football | English Premier League | Tottenham - Arsenal
2026-12-06T17:30 | football | German Bundesliga | Elversberg - Stuttgart
2026-12-06T17:30 | football | Poland Ekstraklasa | Piast - Jagiellonia
2026-12-06T18:00 | football | Italy Serie A | Juventus - Udinese
2026-12-06T18:00 | football | MLS | Charlotte - Charlotte
2026-12-06T18:30 | football | Spain Primera Division | Getafe - Valencia
2026-12-06T19:00 | american-football | NFL | Bears - Jaguars
2026-12-06T19:00 | american-football | NFL | Browns - Bengals
2026-12-06T19:00 | american-football | NFL | Buccaneers - Chargers
2026-12-06T19:00 | american-football | NFL | Falcons - Lions
2026-12-06T19:00 | american-football | NFL | Giants - 49ers
2026-12-06T19:00 | american-football | NFL | Saints - Packers
2026-12-06T19:00 | american-football | NFL | Titans - Commmanders
2026-12-06T19:00 | football | Portugal Primeira Liga | Estoril - Vitoria Guimaraes
2026-12-06T20:00 | football | CAF African Champions League | Nouadhibou - ES Tunis
2026-12-06T20:45 | football | France Ligue 1 | Marseille - Nice
2026-12-06T20:45 | football | Italy Serie A | Milan - Parma
2026-12-06T21:00 | football | Spain Primera Division | Atl. Madrid - Betis
2026-12-06T21:00 | ice-hockey | NHL | Pens - Sharks
2026-12-06T21:30 | football | MLS | FC Dallas - St. Louis City
2026-12-06T21:30 | football | Portugal Primeira Liga | Famalicao - Academico
2026-12-06T21:30 | basketball | NBA | Rockets - Suns
2026-12-06T22:00 | football | Chile Primera Division | Cobresal - Colo Colo
2026-12-06T22:00 | football | Chile Primera Division | U. de Chile - U. La Calera
2026-12-06T22:05 | american-football | NFL | Broncos - Dolphins
2026-12-06T22:05 | american-football | NFL | Cardinals - Eagles
2026-12-06T22:25 | american-football | NFL | Patriots - Bills
2026-12-06T22:25 | american-football | NFL | Vikings - Panthers
2026-12-06T23:00 | football | Argentina Superliga | River Plate - Independiente
2026-12-06T23:00 | basketball | NBA | Jazz - Bucks
2026-12-07T00:00 | basketball | NBA | Cavaliers - Magic
2026-12-07T00:00 | basketball | NBA | Knicks - Wizards
2026-12-07T00:30 | football | Colombia Primera Division | Medellin - Atl. Nacional
2026-12-07T00:30 | football | Colombia Primera Division | Once Caldas - Santa Fe
2026-12-07T02:20 | american-football | NFL | Steelers - Texans
2026-12-12T15:00 | boxing | Boxing | Dmitry Bivol - Callum Smith
2026-12-12T17:15 | football | France Ligue 1 | Paris Saint-Germain - Paris
2026-12-12T17:15 | football | Italy Serie B | Cesena - Palermo
2026-12-12T17:30 | handball | Women's EHF Euro | Hungary - Romania
2026-12-12T17:30 | football | Poland Ekstraklasa | Motor - Widzew Lodz
2026-12-12T18:00 | american-football | NCAA | Prairie View A&M - South Carolina
2026-12-12T18:00 | handball | Slovakia Extraliga | Bojnice - Presov
2026-12-12T18:00 | football | Czech Chance Liga | Hradec - Brno
2026-12-12T18:00 | football | Italy Serie A | Lecce - Sassuolo
2026-12-12T18:00 | football | FIFA Intercontinental Cup | Palmeiras - Mamelodi Sundowns
2026-12-12T18:00 | football | Switzerland Super League | Zurich - Grasshopper
2026-12-12T18:00 | football | Switzerland Super League | Zurich - Grasshoppers
2026-12-12T18:00 | ice-hockey | Swiss Games | Switzerland - Czech Republic
2026-12-12T18:15 | football | Belgium Pro League | RAAL - Antwerp
2026-12-12T18:30 | football | English Premier League | Manchester City - Chelsea
2026-12-12T18:30 | football | German Bundesliga | B. M'gladbach - E. Frankfurt
2026-12-12T18:30 | football | Saudi Professional League | Al Nassr - Al Shabab
2026-12-12T18:30 | football | Spain Primera Division | Malaga - Barcelona
2026-12-12T18:30 | football | Spain LaLiga 2 | Real Oviedo - Real Sociedad II
2026-12-12T18:45 | other | World Championship | Sweden - Switzerland
2026-12-12T18:45 | football | Netherlands Eredivisie | Heerenveen - GA Eagles
2026-12-12T18:45 | football | Spain 1ª RFEF G1 | R. Unión - Pontevedra
2026-12-12T19:00 | boxing | Boxing | Michel Soro - George Liddard
2026-12-12T19:00 | football | Portugal Primeira Liga | Maritimo - Rio Ave
2026-12-12T19:00 | ice-hockey | NHL | Bruins - Devils
2026-12-12T19:00 | ice-hockey | NHL | Jackets - Canadiens
2026-12-12T19:00 | tennis | ATP Next Gen Finals | M. Landaluce - R. Sakamoto
2026-12-12T19:30 | football | Austria Bundesliga | Rapid Wien - Ried
2026-12-12T19:30 | football | Hungary NB I | Vasas - Ujpest
2026-12-12T20:00 | football | CAF Confederation Cup | CR Belouizdad - Red Arrows
2026-12-12T20:00 | football | France Ligue 2 | Metz - Reims
2026-12-12T20:15 | football | Poland Ekstraklasa | Slask - Gornik
2026-12-12T20:30 | football | German 2 Bundesliga | Dynamo Dresden - Cottbus
2026-12-12T20:30 | football | Switzerland Super League | Young Boys - Lausanne Sport
2026-12-12T20:45 | football | Belgium Pro League | Beveren - Cercle Brugge
2026-12-12T20:45 | football | Belgium Pro League | Waregem - St. Liege
2026-12-12T20:45 | football | France Ligue 1 | Angers - Strasbourg
2026-12-12T20:45 | football | France Ligue 1 | Brest - Troyes
2026-12-12T20:45 | football | France Ligue 1 | Le Havre - Le Mans
2026-12-12T20:45 | football | France Ligue 1 | Nice - Lens
2026-12-12T20:45 | football | Italy Serie A | Como - Bologna
2026-12-12T21:00 | football | Netherlands Eredivisie | Zwolle - Excelsior
2026-12-12T21:00 | football | Spain Primera Division | Betis - Racing
2026-12-12T21:00 | football | Spain LaLiga 2 | Las Palmas - Celta de Vigo II
2026-12-12T21:00 | tennis | ATP Next Gen Finals | J. Kumstat - D. Blanch
2026-12-12T21:30 | football | Portugal Primeira Liga | Gil Vicente - Sporting
2026-12-12T21:30 | basketball | NCAA | St. John's - Alabama
2026-12-12T21:30 | ice-hockey | NHL | Wild - Jets
2026-12-12T22:00 | basketball | NCAA | Louisville - Kentucky
2026-12-12T22:30 | basketball | NCAA | Cal St Fullerton - BYU
2026-12-12T22:30 | basketball | NCAA | Clemson - TCU
2026-12-12T23:00 | boxing | Boxing | Hebert Conceicao - Isaias Lucero
2026-12-12T23:00 | football | Argentina Superliga | Rosario Central - River Plate
2026-12-12T23:00 | basketball | NBA | Grizzlies - Bucks
2026-12-12T23:30 | basketball | NCAA | Miami - Texas
2026-12-13T00:00 | mma | UFC Fight Night | Preliminaries
2026-12-13T00:30 | football | MLS | New England - Charlotte
2026-12-13T00:30 | basketball | NCAA | Saint Mary's - New Mexico
2026-12-13T01:00 | basketball | NBA | Wizards - Hornets
2026-12-13T01:00 | ice-hockey | NHL | Leafs - Knights
2026-12-13T01:00 | ice-hockey | NHL | Mammoth - Blackhawks
2026-12-13T01:00 | ice-hockey | NHL | Senators - Oilers
2026-12-13T01:30 | basketball | NBA | 76ers - Magic
2026-12-13T02:00 | boxing | Boxing | Erislandy Lara - Tim Tszyu
2026-12-13T02:00 | basketball | NBA | Cavaliers - Warriors
2026-12-13T02:30 | basketball | NBA | Heat - Knicks
2026-12-13T03:00 | mma | UFC Fight Night | Oliveira - Lopes
2026-12-13T03:00 | football | MLS | Whitecaps - St. Louis City
2026-12-13T03:00 | basketball | NBA | Suns - Mavericks
2026-12-13T03:00 | ice-hockey | NHL | Avalanche - Capitals
2026-12-13T03:30 | cricket | 1st Test Day 4 | Australia - New Zealand
2026-12-13T03:30 | basketball | NBA | Jazz - Nuggets
2026-12-13T04:00 | basketball | NBA | Blazers - Hawks
2026-12-13T04:00 | ice-hockey | NHL | Kraken - Predators
2026-12-13T04:00 | ice-hockey | NHL | Los Angeles Kings - Canucks
`;

/** The schedule of stream2watch on 2026-12-27, without its 24/7 channels. In UTC. */
const STREAM2WATCH = `
2026-12-27T18:00Z | american-football | NFL | NFL RedZone
2026-12-27T21:05Z | american-football | NFL | Tennessee Titans at Las Vegas Raiders
2026-12-27T21:25Z | american-football | NFL | San Francisco 49ers at Kansas City Chiefs
2026-12-28T01:20Z | american-football | NFL | Jacksonville Jaguars at Dallas Cowboys
2026-12-28T22:00Z | american-football | College Football | Duke Blue Devils at Arizona Wildcats
2026-12-29T01:15Z | american-football | NFL | New York Giants at Detroit Lions
2026-12-30T02:00Z | american-football | College Football | Houston Cougars at Oregon Ducks
2026-12-30T16:30Z | american-football | College Football | Louisville Cardinals at Auburn Tigers
2026-12-30T20:00Z | american-football | College Football | Penn State Nittany Lions at Kentucky Wildcats
2026-12-27T23:00Z | basketball | NBA | Washington Wizards vs. Cleveland Cavaliers
2026-12-27T23:00Z | basketball | NBA | Charlotte Hornets vs. Miami Heat
2026-12-27T23:00Z | basketball | NBA | Brooklyn Nets vs. New York Knicks
2026-12-27T23:00Z | basketball | NBA | Milwaukee Bucks vs. Orlando Magic
2026-12-27T23:00Z | basketball | NBA | Utah Jazz vs. Sacramento Kings
2026-12-28T00:00Z | basketball | NBA | Portland Trail Blazers vs. Detroit Pistons
2026-12-28T00:00Z | basketball | NBA | Atlanta Hawks vs. San Antonio Spurs
2026-12-28T01:00Z | basketball | NBA | Indiana Pacers vs. Denver Nuggets
2026-12-28T01:30Z | basketball | NBA | Minnesota Timberwolves vs. Golden State Warriors
2026-12-28T02:00Z | basketball | NBA | Philadelphia 76ers vs. LA Clippers
2026-12-28T02:00Z | basketball | NBA | Memphis Grizzlies vs. Los Angeles Lakers
2026-12-29T00:00Z | basketball | College Basketball | Jackson State Tigers at Ole Miss Rebels
2026-12-29T00:00Z | basketball | College Basketball | Gardner-Webb Runnin' Bulldogs at Kentucky Wildcats
2026-12-29T00:30Z | basketball | NBA | New Orleans Pelicans vs. Toronto Raptors
2026-12-29T00:30Z | basketball | College Basketball | Mississippi Valley State Delta Devils at Texas Tech Red Raiders
2026-12-29T01:00Z | basketball | NBA | Cleveland Cavaliers vs. Boston Celtics
2026-12-29T01:00Z | basketball | College Basketball | Washington State Cougars at LSU Tigers
2026-12-29T02:00Z | basketball | NBA | Golden State Warriors vs. Phoenix Suns
2026-12-29T02:00Z | basketball | College Basketball | Incarnate Word Cardinals at Arizona Wildcats
2026-12-29T03:30Z | basketball | NBA | Minnesota Timberwolves vs. Denver Nuggets
2026-12-27T19:00Z | other | Darts | 2026/27 World Championships, Day 14 - Evening Session
2026-12-28T12:30Z | other | Darts | 2026/27 World Championships, Day 15 - Morning Session
2026-12-28T19:00Z | other | Darts | 2026/27 World Championships, Day 15 - Evening Session
2026-12-29T12:30Z | other | Darts | 2026/27 World Championships, Day 16 - Morning Session
2026-12-29T19:00Z | other | Darts | 2026/27 World Championships, Day 16 - Evening Session
2026-12-27T22:00Z | ice-hockey | NHL | New York Rangers vs. St. Louis Blues
2026-12-27T23:00Z | ice-hockey | NHL | Edmonton Oilers vs. Columbus Blue Jackets
2026-12-28T00:00Z | ice-hockey | NHL | Dallas Stars vs. Montreal Canadiens
2026-12-28T00:00Z | ice-hockey | NHL | Boston Bruins vs. New Jersey Devils
2026-12-28T00:00Z | ice-hockey | NHL | Ottawa Senators vs. New York Islanders
2026-12-28T01:00Z | ice-hockey | NHL | Colorado Avalanche vs. Anaheim Ducks
2026-12-31T23:00Z | other | PPV | Kill Tony LIVE New Year's Eve 2026
`;

const readEvents = (
  sourceId: string,
  text: string,
  separator: RegExp,
  readStart: (start: string) => Date,
): SportsEvent[] =>
  text
    .trim()
    .split("\n")
    .map((line, index) => {
      const [start = "", sport, league = "", title = ""] = line.split(" | ");
      const [home, away] = title.split(separator);
      const externalId = String(index + 1);
      return buildEvent({
        id: `${sourceId}:${externalId}`,
        sport: sportSchema.parse(sport),
        title,
        teams: home && away ? [home, away] : undefined,
        league,
        startsAt: readStart(start),
        sources: [{ sourceId, externalId }],
      });
    });

export const rojadirectaEvents = readEvents(
  "rojadirecta",
  ROJADIRECTA,
  / - /,
  (start) => parseSourceTime(start, "Europe/Madrid"),
);

export const stream2watchEvents = readEvents(
  "stream2watch",
  STREAM2WATCH,
  / (?:vs\.|at) /,
  (start) => new Date(start),
);
