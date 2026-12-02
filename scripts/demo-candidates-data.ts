export type DemoCandidate = {
  id: string;
  application_number: string;
  name: string;
  parent_name: string;
  date_of_birth: string;
  document_reference: string;
  document_type: 'income' | 'domicile';
  issuing_authority: string;
  issue_date: string;
  expiry_date: string;
  location: string;
};

const people: [string, string][] = [
  ['Rina Das', 'Amal Das'],
  ['Amal Sen', 'Bimal Sen'],
  ['Shreyasi Dutta', 'Rabindranath Bhattacharya'],
  ['Kabir Hossain', 'Yusuf Hossain'],
  ['Ananya Ghosh', 'Pradip Ghosh'],
  ['Rohan Banerjee', 'Subrata Banerjee'],
  ['Mousumi Paul', 'Dipak Paul'],
  ['Arjun Roy', 'Sanjay Roy'],
  ['Nandita Sarkar', 'Bimal Sarkar'],
  ['Farhan Ali', 'Imran Ali'],
  ['Priya Chakraborty', 'Ashok Chakraborty'],
  ['Suman Barman', 'Nitish Barman'],
  ['Debjani Mitra', 'Ashim Mitra'],
  ['Tanmoy Saha', 'Gopal Saha'],
  ['Ritika Sharma', 'Rakesh Sharma'],
  ['Abhishek Jha', 'Manoj Jha'],
  ['Sneha Karmakar', 'Bishu Karmakar'],
  ['Imran Hussain', 'Rashid Hussain'],
  ['Pooja Singh', 'Rajesh Singh'],
  ['Sourav Biswas', 'Tapan Biswas'],
  ['Ankita Das', 'Haripada Das'],
  ['Rahul Verma', 'Suresh Verma'],
  ['Laboni Mondal', 'Sushil Mondal'],
  ['Vikram Yadav', 'Ram Yadav'],
  ['Sudipa Roy', 'Kamal Roy'],
  ['Nasrin Begum', 'Abdul Karim'],
  ['Partha Pratim Dey', 'Nirmal Dey'],
  ['Ishita Sen', 'Pranab Sen'],
  ['Bijoy Oraon', 'Mangal Oraon'],
  ['Fatema Khatun', 'Siraj Miah'],
  ['Anirban Chatterjee', 'Debabrata Chatterjee'],
  ['Rumpa Ghosh', 'Swapan Ghosh'],
  ['Sabir Ahmed', 'Kasim Ahmed'],
  ['Trisha Pal', 'Goutam Pal'],
  ['Subhajit Das', 'Ashoke Das'],
  ['Megha Agarwal', 'Vinod Agarwal'],
  ['Bapan Sarkar', 'Haren Sarkar'],
  ['Joyee Bhattacharya', 'Amitabh Bhattacharya'],
  ['Kaushik Roy', 'Dilip Roy'],
  ['Samima Yeasmin', 'Abdul Jalil'],
  ['Prosenjit Barui', 'Madan Barui'],
  ['Aditi Sharma', 'Prakash Sharma'],
  ['Rajib Saha', 'Bhola Saha'],
  ['Nabanita Dutta', 'Pradip Dutta'],
  ['Salimuddin Ahmed', 'Baharuddin Ahmed'],
  ['Puja Kumari', 'Shankar Prasad'],
  ['Debashis Paul', 'Tushar Paul'],
  ['Ruksana Parvin', 'Ismail Miah'],
  ['Arindam Bose', 'Swarup Bose'],
  ['Mina Lama', 'Passang Lama'],
];

const places = [
  'Siliguri',
  'Jalpaiguri',
  'Ward 5, Jalpaiguri',
  'Cooch Behar',
  'Darjeeling',
  'Alipurduar',
  'Malda',
  'Raiganj',
  'Balurghat',
  'Kurseong',
  'Islampur',
  'Mathabhanga',
  'Dhupguri',
  'Kalimpong',
  'Falakata',
];

function date(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const demoCandidates: DemoCandidate[] = people.map(([name, parent], index) => {
  const serial = 1001 + index;
  const kind = index % 2 === 0 ? 'income' : 'domicile';
  const issueMonth = (index % 12) + 1;
  const issueDay = (index % 27) + 1;
  const birthYear = 1976 + (index % 26);
  const birthMonth = ((index * 3) % 12) + 1;
  const birthDay = ((index * 5) % 27) + 1;
  return {
    id: `WB-${serial}`,
    application_number: `APP-2026-${String(142 + index).padStart(4, '0')}`,
    name,
    parent_name: parent,
    date_of_birth: date(birthYear, birthMonth, birthDay),
    document_reference: `${kind === 'income' ? 'INC' : 'DOM'}-2026-${serial}`,
    document_type: kind,
    issuing_authority:
      kind === 'income'
        ? 'Office of the Block Development Officer'
        : 'Office of the Sub-Divisional Officer',
    issue_date: date(2026, issueMonth, issueDay),
    expiry_date: date(kind === 'income' ? 2027 : 2031, issueMonth, issueDay),
    location: places[index % places.length],
  };
});
