/** The people in the clickable prototype, so a demo opens on faces everyone already knows. All of them are made up. */
export interface Cast { no: string; name: string; job: string; level: string; manager: string; unit: string; city: string; country: string; hired: string; promoted: string | null; what: string; how: string; mid: string }

/** Ratings run by year and end in 2026: S is Standout, A is Achiever, N is Needs Improvement. */
export const CAST: Cast[] = [
  {"no": "E104821", "name": "Amanda Reyes", "job": "Full stack development", "level": "Vice President", "manager": "David Okafor", "unit": "Client Onboarding", "city": "New York", "country": "US", "hired": "2017-07-01", "promoted": "2024-01-01", "what": "AAASASASS", "how": "AASAASAAA", "mid": "AA"},
  {"no": "E126054", "name": "Claire Beaumont", "job": "Cybersecurity", "level": "Executive Director", "manager": "David Okafor", "unit": "Security", "city": "Frankfurt", "country": "DE", "hired": "2025-03-01", "promoted": null, "what": "AA", "how": "SS", "mid": "AA"},
  {"no": "E071233", "name": "Helen Marsh", "job": "Engineering management", "level": "Executive Director", "manager": "David Okafor", "unit": "Core Engineering", "city": "New York", "country": "US", "hired": "2009-06-01", "promoted": "2019-01-01", "what": "AAAASAAAAAAASAAAA", "how": "AASAAAAAAASAAAAAA", "mid": "AA"},
  {"no": "E088406", "name": "Ines Duarte", "job": "Product management", "level": "Executive Director", "manager": "David Okafor", "unit": "Client Platforms", "city": "London", "country": "GB", "hired": "2012-08-01", "promoted": "2024-01-01", "what": "AAAASAASASASSS", "how": "AASAAASASASSSA", "mid": "SS"},
  {"no": "E112907", "name": "Lena Hoffmann", "job": "Program management", "level": "Vice President", "manager": "David Okafor", "unit": "Program Office", "city": "Frankfurt", "country": "DE", "hired": "2018-10-01", "promoted": "2022-01-01", "what": "AAASAAAA", "how": "AAAAASAA", "mid": "AA"},
  {"no": "E118340", "name": "Mei Tanaka", "job": "Full stack development", "level": "Vice President", "manager": "David Okafor", "unit": "Client Onboarding", "city": "New York", "country": "US", "hired": "2019-09-01", "promoted": "2025-01-01", "what": "AAAASAA", "how": "ASSSSSS", "mid": "AS"},
  {"no": "E099518", "name": "Omar Haddad", "job": "Solution architecture", "level": "Vice President", "manager": "David Okafor", "unit": "Client Onboarding", "city": "Dallas", "country": "US", "hired": "2014-04-01", "promoted": "2020-01-01", "what": "AASAAAAASAAAA", "how": "AAAAAASAAAAAA", "mid": "AA"},
  {"no": "E097215", "name": "Stephen Cole", "job": "Full stack development", "level": "Vice President", "manager": "David Okafor", "unit": "Client Onboarding", "city": "Dallas", "country": "US", "hired": "2015-03-01", "promoted": "2023-01-01", "what": "AASAASAASAAA", "how": "AAAAAAAAAAAA", "mid": "AA"},
  {"no": "E093550", "name": "Kofi Mensah", "job": "Product management", "level": "Vice President", "manager": "Ines Duarte", "unit": "Portfolio Tools", "city": "London", "country": "GB", "hired": "2014-05-01", "promoted": "2021-01-01", "what": "AAAAAASAAASAA", "how": "AASAAAAASAAAA", "mid": "AA"},
  {"no": "E116430", "name": "Lucas Meyer", "job": "Product design", "level": "Associate", "manager": "Ines Duarte", "unit": "Portfolio Tools", "city": "London", "country": "GB", "hired": "2019-02-01", "promoted": "2023-01-01", "what": "AAAAASAA", "how": "AAAAAAAA", "mid": "AA"},
  {"no": "E129417", "name": "Elena Rossi", "job": "Data engineering", "level": "Associate", "manager": "Helen Marsh", "unit": "Data Services", "city": "New York", "country": "US", "hired": "2024-08-01", "promoted": null, "what": "AAA", "how": "AAA", "mid": "AA"},
  {"no": "E124760", "name": "Arjun Iyer", "job": "Site reliability", "level": "Associate", "manager": "Helen Marsh", "unit": "Reliability", "city": "Bengaluru", "country": "IN", "hired": "2022-07-01", "promoted": "2025-01-01", "what": "AASAS", "how": "AAAAS", "mid": "AS"},
  {"no": "E102977", "name": "Ravi Menon", "job": "Site reliability", "level": "Vice President", "manager": "Helen Marsh", "unit": "Reliability", "city": "Bengaluru", "country": "IN", "hired": "2016-04-01", "promoted": "2022-01-01", "what": "AAAAASAAAAA", "how": "AAAAAAAAAAA", "mid": "AA"},
  {"no": "E121688", "name": "Tomas Varga", "job": "Data engineering", "level": "Associate", "manager": "Helen Marsh", "unit": "Data Services", "city": "London", "country": "GB", "hired": "2021-10-01", "promoted": "2025-01-01", "what": "AAAAAA", "how": "AAAAAN", "mid": "AA"},
  {"no": "E122015", "name": "Tara Singh", "job": "Data engineering", "level": "Associate", "manager": "Helen Marsh", "unit": "Data Services", "city": "Bengaluru", "country": "IN", "hired": "2021-01-01", "promoted": "2024-01-01", "what": "AAAAAA", "how": "AAAAAA", "mid": "AA"},
  {"no": "E119872", "name": "Nadia Haddad", "job": "Cybersecurity", "level": "Associate", "manager": "Claire Beaumont", "unit": "Security", "city": "Frankfurt", "country": "DE", "hired": "2019-05-01", "promoted": "2023-01-01", "what": "AAAAAAAA", "how": "AASASSSS", "mid": "AS"},
];

/** Text, where it came from, status, latest check-in, who wrote it. */
export const CAST_GOALS: Record<string, [string, string, string, string, string][]> = {
  E104821: [["Cut client onboarding from 9 days to 5", "o", "Met", "4.8 days, and steady for six weeks.", "Amanda"], ["Publish a shared component library", "s", "Moved", "Agreed to move this to Q1. Tell me sooner next time.", "David"], ["Move onboarding to the new data service", "m", "Met", "A clean launch. Thank you.", "David"], ["Halve severity-one incidents", "f", "Met", "Three so far this year, against eight last year.", "Amanda"], ["Mentor two new developers", "m", "Met", "Both now ship on their own.", "Amanda"]],
  E126054: [["Close every high-risk finding within 30 days", "f", "Met", "All closed by day 24.", "Claire"], ["Move security reviews earlier in each release", "o", "On track", "Seven of nine teams have switched.", "Claire"], ["Hire two security engineers in Frankfurt", "m", "Met", "Both start in September.", "Claire"]],
  E071233: [["No client outage longer than an hour", "f", "Met", "Longest this year was 38 minutes.", "Helen"], ["Retire the old data service", "o", "Met", "Switched off this morning.", "Helen"], ["Two ready successors for each lead role", "f", "Behind", "Data Services still has one. Let us talk about Elena.", "David"], ["Every team uses AI tools each week", "o", "On track", "Eight of eleven teams, up from three.", "Helen"]],
  E088406: [["Bring portfolio tools to 900 advisors", "o", "Met", "1,200 advisors now use them.", "Ines"], ["Launch client reporting in three countries", "m", "Met", "Live in the UK, Germany and Switzerland.", "Ines"], ["Cut the backlog of advisor requests by half", "o", "Met", "Down 58%.", "Ines"], ["Name a deputy for each product", "f", "Met", "Kofi is deputy for Portfolio Tools.", "Ines"]],
  E112907: [["Run one release calendar for all teams", "m", "Met", "Every team plans from it.", "Lena"], ["Halve the time to open an account", "o", "On track", "Three of the four steps are done.", "Lena"], ["Simplify the monthly report to one page", "s", "Met", "One page since June.", "Lena"]],
  E118340: [["Lead the onboarding launch in two regions", "o", "Met", "Both regions live on the planned day.", "Mei"], ["Coach four developers through certification", "m", "Met", "All four passed.", "Mei"], ["Every team uses AI tools each week", "o", "Met", "The team reviews code with it daily.", "Mei"], ["Retire three old onboarding screens", "s", "Met", "The last one is gone.", "Mei"], ["Halve severity-one incidents", "f", "Met", "None in our area since April.", "Mei"]],
  E099518: [["Design the 2027 onboarding architecture", "m", "On track", "First draft shared with Operations.", "Omar"], ["Cut vendor systems from seven to four", "o", "Behind", "Five left. Which one is next?", "David"], ["Halve severity-one incidents", "f", "Met", "Design reviews now cover every change.", "Omar"]],
  E097215: [["Move account data to the new service", "m", "Met", "No errors in the final check.", "Stephen"], ["Hand two services to the team", "s", "Behind", "One handed over. The second needs a date.", "David"], ["Halve severity-one incidents", "f", "Met", "My fix from May has held.", "Stephen"]],
  E093550: [["Bring portfolio tools to 900 advisors", "o", "Met", "Germany alone added 210.", "Kofi"], ["Name one owner for each product decision", "m", "Met", "All eleven are listed.", "Kofi"], ["Run monthly advisor interviews", "s", "On track", "Ten of twelve done.", "Kofi"]],
  E116430: [["Redesign the advisor home page", "m", "Met", "Advisors find what they need in two clicks.", "Lucas"], ["Every team uses AI tools each week", "o", "On track", "Using it for first drafts of screens.", "Lucas"]],
  E129417: [["Rebuild the client data feed", "m", "Met", "Runs in 6 minutes, down from 50.", "Elena"], ["Retire the old data service", "o", "Met", "Handled the last migration.", "Elena"], ["Learn the risk data model", "s", "Met", "Passed the internal course.", "Elena"]],
  E124760: [["No client outage longer than an hour", "f", "Met", "Led recovery both times.", "Arjun"], ["Automate the weekly recovery test", "m", "Behind", "Two regions still run by hand.", "Helen"], ["Share on-call across three cities", "o", "Behind", "London joins in January.", "Arjun"]],
  E102977: [["No client outage longer than an hour", "f", "Met", "38 minutes at worst.", "Ravi"], ["Write one recovery guide for all teams", "m", "Met", "In use since July.", "Ravi"], ["Share on-call across three cities", "o", "On track", "Bengaluru and New York are live.", "Ravi"]],
  E121688: [["Clean up client address data", "m", "Behind", "We agreed to narrow this to three countries.", "Helen"], ["Retire the old data service", "o", "Met", "My reports have moved.", "Tomas"]],
  E122015: [["Publish a data dictionary", "m", "Met", "Used by nine teams.", "Tara"], ["Retire the old data service", "o", "Met", "Checked every record count.", "Tara"]],
  E119872: [["Close every high-risk finding within 30 days", "f", "Met", "Average is 17 days.", "Nadia"], ["Train every team on secure design", "m", "On track", "18 of 22 teams trained.", "Nadia"]],
};

/** Employee numbers worth remembering. Each one is a case we can demo and test. */
export const STORY = {
  ceo: 'E010001',
  /** Leads the leader above David. */
  priya: 'E041275',
  /** Managing Director. Eight direct reports, 240 people in all. */
  david: 'E060418',
  /** Covers Wealth Technology for HR. */
  grace: 'E083360',
  /** Covers Technology in India for HR, and nothing else. */
  anika: 'E090571',
  admin: 'E077201',
  auditor: 'E079946',
  /** Closed two development areas from last year, with strong feedback. */
  amanda: 'E104821',
  /** One development area open for two years. */
  stephen: 'E097215',
  /** Her closed development area has come back. */
  ines: 'E088406',
  /** Rated Achiever, with Standout evidence. */
  lena: 'E112907',
  /** Rated Standout, with thin evidence. */
  arjun: 'E124760',
  helen: 'E071233', omar: 'E099518', claire: 'E126054', kofi: 'E093550', ravi: 'E102977', elena: 'E129417', mei: 'E118340',
} as const;
