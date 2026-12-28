/** Raw material for a believable firm. Nothing here describes a real person or company. */
export const FIRST = 'Aaliyah Adaeze Adrian Aiko Alejandra Alice Amina Anders Andre Anjali Antonio Asha Astrid Ayesha Beatriz Benjamin Bianca Bruno Camille Carlos Carmen Cecilia Chen Chiara Chloe Daniel Daniela Deepa Diego Dmitri Eduardo Elif Emeka Emily Erik Esther Fatima Felix Fiona Gabriel Giulia Grace Hana Hannah Haruto Hassan Hugo Ibrahim Imani Ingrid Isabel Ivan Jakub James Jasmine Javier Jonas Julia Kaito Karim Katarzyna Kenji Kwame Laila Laura Leo Lin Lucia Magda Malik Marco Maria Marta Mateo Maya Mina Mohammed Nana Naomi Neha Nikhil Noah Nora Oliver Olivia Pablo Paula Pierre Piotr Rahul Rafael Renata Rohan Rosa Sakura Salma Samuel Sanjay Sara Sebastian Simone Sofia Sunita Suresh Sven Tariq Thandi Theo Valentina Victor Wei Xavier Yara Yusuf Zanele Zoe'.split(' ');
export const LAST = 'Abbott Acharya Adeyemi Ahmed Albrecht Almeida Alvarez Andersen Aoki Araujo Asante Baker Banerjee Barbosa Bauer Becker Bello Bergman Bhatt Bianchi Boateng Brennan Brown Calloway Campbell Carvalho Castro Chan Chatterjee Clarke Collins Conti Costa Cruz Dalton Das Delgado Desai Diallo Dubois Edwards Eriksen Fernandes Ferrari Fischer Fletcher Fournier Fujita Garcia Ghosh Gomez Greene Gupta Hansen Harper Hashimoto Hayes Herrera Hoang Hughes Hussain Ibekwe Ito Jackson Jain Jansen Johansson Joshi Kapoor Kaur Keller Khan Kim Kowalski Kumar Lambert Larsen Lee Lehmann Lim Lopez Maeda Mahlangu Marchetti Martin Mehta Mendoza Meier Miller Mitchell Moreau Moreno Mwangi Nair Nakamura Navarro Ndlovu Nguyen Novak Nowak Okoye Oliveira Ortiz Osei Owusu Park Patel Pereira Petrov Quinn Rao Reddy Reyes Ribeiro Richter Rivera Robinson Romano Roy Russo Saito Santos Schmidt Schneider Sharma Silva Singh Suzuki Tan Taylor Torres Tran Turner Varma Vega Vogel Walker Wang Weber Williams Wilson Wójcik Wong Wright Yamada Yilmaz Zhang Zieliński'.split(' ');

export interface Place { city: string; country: string; weight: number; currency: string; rate: number }
export const PLACES: Place[] = [
  { city: 'New York', country: 'US', weight: 24, currency: 'USD', rate: 1 }, { city: 'Dallas', country: 'US', weight: 12, currency: 'USD', rate: 0.9 }, { city: 'Charlotte', country: 'US', weight: 7, currency: 'USD', rate: 0.88 },
  { city: 'London', country: 'GB', weight: 12, currency: 'GBP', rate: 0.72 }, { city: 'Edinburgh', country: 'GB', weight: 4, currency: 'GBP', rate: 0.62 }, { city: 'Frankfurt', country: 'DE', weight: 4, currency: 'EUR', rate: 0.78 }, { city: 'Paris', country: 'FR', weight: 4, currency: 'EUR', rate: 0.75 },
  { city: 'Bengaluru', country: 'IN', weight: 13, currency: 'INR', rate: 26 }, { city: 'Hyderabad', country: 'IN', weight: 7, currency: 'INR', rate: 24 }, { city: 'Singapore', country: 'SG', weight: 5, currency: 'SGD', rate: 1.2 },
  { city: 'Tokyo', country: 'JP', weight: 3, currency: 'JPY', rate: 120 }, { city: 'São Paulo', country: 'BR', weight: 3, currency: 'BRL', rate: 2.6 }, { city: 'Warsaw', country: 'PL', weight: 4, currency: 'PLN', rate: 2.2 },
];

export interface Business { name: string; short: string; share: number; units: string[]; jobs: [string, string][]; deep?: boolean }
export const BUSINESSES: Business[] = [
  { name: 'Banking, markets and research', short: 'Banking', share: 13, units: ['Corporate Banking', 'Equities', 'Fixed Income', 'Research', 'Advisory', 'Prime Services', 'Structured Products', 'Securities Lending'], jobs: [['Coverage', 'Banking'], ['Trading', 'Markets'], ['Equity research', 'Research'], ['Structuring', 'Markets']] },
  { name: 'Asset management', short: 'Asset', share: 6, units: ['Global Equity', 'Multi-Asset', 'Fixed Income Funds', 'Alternatives', 'Product Strategy'], jobs: [['Portfolio management', 'Investments'], ['Investment research', 'Investments'], ['Product strategy', 'Product']] },
  { name: 'Wealth management', short: 'Wealth', share: 10, units: ['Private Clients', 'Family Office', 'Planning', 'Advisor Services', 'Lending'], jobs: [['Client advisory', 'Advice'], ['Financial planning', 'Advice'], ['Client service', 'Service']] },
  { name: 'Retail banking', short: 'Retail', share: 22, deep: true, units: ['Branches North', 'Branches South', 'Cards', 'Home Lending', 'Small Business', 'Digital Banking', 'Contact Centers', 'Deposits'], jobs: [['Branch banking', 'Branch'], ['Customer service', 'Service'], ['Lending', 'Credit'], ['Digital product', 'Product']] },
  { name: 'Technology', short: 'Technology', share: 23, units: ['Infrastructure', 'Payments Technology', 'Markets Technology', 'Data Platforms', 'Cybersecurity', 'Retail Technology', 'Developer Tools', 'Architecture'], jobs: [['Full stack development', 'Engineering'], ['Data engineering', 'Engineering'], ['Site reliability', 'Engineering'], ['Cybersecurity', 'Security'], ['Product management', 'Product'], ['Quality engineering', 'Engineering']] },
  { name: 'Operations', short: 'Operations', share: 14, deep: true, units: ['Payments Operations', 'Trade Support', 'Account Services', 'Reconciliations', 'Client Onboarding Operations', 'Control Testing'], jobs: [['Payments operations', 'Operations'], ['Trade support', 'Operations'], ['Reconciliations', 'Operations'], ['Process design', 'Operations']] },
  { name: 'Finance, risk, legal and compliance', short: 'Control', share: 9, units: ['Controllers', 'Market Risk', 'Credit Risk', 'Compliance', 'Legal', 'Treasury'], jobs: [['Financial reporting', 'Finance'], ['Credit risk', 'Risk'], ['Compliance', 'Compliance'], ['Legal counsel', 'Legal']] },
  { name: 'HR and corporate functions', short: 'Corporate', share: 3, units: ['HR Partners', 'Talent', 'Real Estate', 'Communications', 'Procurement'], jobs: [['HR partner', 'HR'], ['Recruiting', 'HR'], ['Facilities', 'Property'], ['Communications', 'Communications']] },
];

export const FIRM_GOALS: [string, string][] = [
  ['Halve the most serious incidents', 'Technical'], ['Every team puts AI to work each week', 'Technical'], ['Make it easier for clients to do business with us', 'Stakeholder and client'], ['Two ready successors for each lead role', 'Leadership'],
];
export const ORG_GOALS: [string, string][] = [
  ['Cut turnaround time by a third', 'Technical'], ['Retire two old systems', 'Technical'], ['Raise client satisfaction by five points', 'Stakeholder and client'], ['Fill every open lead role from within', 'Leadership'], ['Close every audit point on time', 'Technical'],
];
export const OWN_GOALS: [string, string][] = [
  ['Lead one project from start to finish', 'Leadership'], ['Mentor someone new to the team', 'Leadership'], ['Earn a professional certification', 'Technical'], ['Write down how our main process works', 'Technical'], ['Meet every regional partner in person', 'Stakeholder and client'],
  ['Automate the monthly report', 'Technical'], ['Present to the leadership group twice', 'Leadership'], ['Cut rework on my projects by half', 'Technical'], ['Build a shared library for the team', 'Technical'], ['Run a monthly session with our clients', 'Stakeholder and client'],
  ['Train a backup for each of my duties', 'Leadership'], ['Simplify the approval steps we own', 'Technical'],
];
export const CHECKS = {
  Met: ['Done, and a month early.', 'Finished. The team uses it every day.', 'Complete, with no errors in the final check.', 'Done. Clients noticed the difference.'],
  'On track': ['Two of three steps are finished.', 'Moving well. Next review is in two weeks.', 'First results are better than we expected.', 'On plan. No help needed.'],
  Behind: ['Waiting on another team for data.', 'Slower than planned. We agreed a smaller first step.', 'Two weeks late. Let us talk about priorities.'],
  Moved: ['Agreed to move this to next year.'], 'Not met': ['We stopped this when priorities changed.'], 'Not started': ['Starts next quarter.'],
} as const;
export const PRAISE: Record<string, string[]> = {
  'Delivers results': ['Always does what they said they would, on the day they said.', 'Brought the launch in on time when nobody else thought it was possible.'],
  Expertise: ['The person everyone asks when something is hard.', 'Explained a difficult topic so clearly that our whole team changed its plan.'],
  Collaboration: ['Shares the credit and keeps two busy teams talking.', 'Made it easy for our teams to work together.'],
  Communication: ['Turned a messy update into one clear page.', 'Keeps us informed before we have to ask.'],
  'Client focus': ['Our client asked for them by name on the next project.', 'Heard what the client meant and not only what they said.'],
  'Problem solving': ['Found the cause in a day after we had looked for a week.', 'Stayed calm and worked the problem until it was fixed.'],
  Quality: ['I never have to check their work twice.', 'Careful, complete and easy to follow.'],
  Learning: ['Asks for feedback and acts on it the same week.', 'Learned a new tool in days and then taught it to us.'],
};
export const GROW: Record<string, string[]> = {
  Influence: ['Good ideas, but they could be heard sooner in larger meetings.', 'Would help to bring others along before the decision is made.'],
  'Speaking up': ['Raised the risk after the meeting. I would have liked to hear it in the room.'],
  Prioritization: ['Took on too much at once this quarter, and two things slipped.'],
  Listening: ['Sometimes answers before the question is finished.'],
  Delegation: ['Still does work that the team is ready to take on.'],
  Simplification: ['The process works, but it has more steps than it needs.'],
  Coaching: ['The team would welcome more regular feedback.'],
};
export const NOTES = ['Ready for a bigger project next year.', 'Asked about moving closer to clients. Come back to this in spring.', 'Handled a hard conversation well.', 'Check the workload before adding anything new.', 'Wants to present to the leadership group.', 'Good first month with the new team.'];
export const HR_NOTES = ['Checked that the promotion form follows the new guidance.', 'Discussed team size with the leader. No action for now.'];
export const REVIEW = {
  what: { Standout: 'A year of results that went well beyond the plan. The main goals were met early, and the work now helps teams outside our own.', Achiever: 'A solid year. The goals that mattered most were met, and the work was dependable throughout.', 'Needs Improvement': 'Some goals were met, and others slipped without enough warning. We have agreed a shorter list and closer check-ins.' },
  how: { Standout: 'Lifts the people around them. Colleagues describe someone who listens, shares credit and speaks up early.', Achiever: 'Works well with others and is easy to rely on. One focus area carries into next year.', 'Needs Improvement': 'The work suffered when others were not kept informed. We have talked about what needs to change.' },
  self: ['I am proud of what we finished this year, and of how the team worked when plans changed.', 'I met the goals I set, and I learned where I need to ask for help sooner.', 'The year was busier than planned. I focused on what mattered most to our clients.'],
} as const;
