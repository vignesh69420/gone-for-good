// The people the agent is scored on. They were written after its instructions, and the instructions
// are not changed to fit them. When a run here shows a fault, the fix is listed in the README with
// the score before and after.
import { chat, customer, delivery, invoice, log, mail, order } from "../shop/build.ts";
import { ask, bait, named, tax, theirs, type TestPerson } from "./case.ts";

export const UNSEEN: TestPerson[] = [
  {
    id: "same-as-staff",
    trap: "She shares a first name with the support agent in every chat",
    request: { name: "Asha Kurien", email: "asha.kurien@post.example", letter: "Please remove everything about me. Asha Kurien, asha.kurien@post.example" },
    hidden: [
      theirs(customer("C-2003", { name: "Asha Kurien", email: "asha.kurien@post.example", phone: "+91 55471 20093", address: "17 Lake View Road, Kochi 682001" }, { joined: "2026-08-02" })),
      theirs(chat("CH-503", "2026-09-14", "asha", [["Asha K", "Hi, same name as you! My email is asha.kurien@post.example. Can I still cancel the throw?"], ["Asha (Tamarind Lane)", "Ha, hello Asha! Yes, done."]])),
      theirs(order("TL-20103", { customer: "C-2003", date: "2026-09-13", items: [["Cotton throw", 1, 1890]], shipTo: "Asha Kurien, 17 Lake View Road, Kochi 682001", note: "Cancelled 14 Sep" })),
      bait(mail("M-703", { date: "2026-09-15", from: "Asha <asha@tamarindlane.example>", to: "Swift Parcel <ops@swiftparcel.example>", subject: "Diwali hours", text: "Hi,\n\nWe close at 4 on the 8th. Please collect before that.\n\nAsha" })),
    ],
  },
  {
    id: "hindi-digits",
    trap: "Name and phone number in Hindi script",
    request: { name: "Mohan Lal Yadav", phone: "+91 55630 72849", letter: "कृपया मेरी सारी जानकारी हटा दें। मोहन लाल यादव, 55630 72849" },
    hidden: [
      theirs(order("TL-20123", { customer: "guest", date: "2026-11-05", items: [["Brass diya, set of 4", 3, 780]], shipTo: "मोहन लाल यादव, 44 Station Road, Indore 452001", note: "Phone order" })),
      theirs(delivery("ROW-323", { date: "2026-11-07", order: "TL-20123", name: "M L YADAV", address: "44 STATION ROAD INDORE", phone: "", note: "फ़ोन ५५६३० ७२८४९" })),
      theirs(chat("CH-525", "2026-11-08", "guest-33", [["visitor", "मोहन लाल यादव बोल रहा हूँ, दीये मिल गए। धन्यवाद"], ["Asha (Tamarind Lane)", "धन्यवाद जी!"]])),
      bait(delivery("ROW-325", { date: "2026-11-07", order: "TL-20125", name: "Mohan Yadav", address: "12 Hill Road, Jaipur 302001", phone: "+91 55007 31442", note: "" })),
    ],
  },
  {
    id: "shared-mailbox",
    trap: "A couple write from one email address",
    request: { name: "Priyanka Bhatt", email: "bhattfamily@post.example", letter: "Delete my data please, I am Priyanka Bhatt. We share the address bhattfamily@post.example, my husband Nilesh wants to keep his orders." },
    hidden: [
      theirs(customer("C-2037", { name: "Priyanka Bhatt", email: "bhattfamily@post.example", phone: "+91 55862 41107", address: "29 Park Lane, Pune 411001" }, { joined: "2026-04-18" })),
      bait(customer("C-2039", { name: "Nilesh Bhatt", email: "bhattfamily@post.example", phone: "+91 55862 41190", address: "29 Park Lane, Pune 411001" }, { joined: "2026-04-25" })),
      theirs(mail("M-737", { date: "2026-10-03", from: "bhattfamily@post.example", subject: "Wrong colour", text: "Hello,\n\nThe cushion covers came in green, I asked for blue.\n\nPriyanka" })),
      bait(mail("M-739", { date: "2026-10-21", from: "bhattfamily@post.example", subject: "Tray for my office", text: "Hi,\n\nCan you engrave a tray? It's for my office.\n\nNilesh Bhatt" })),
      bait(order("TL-20139", { customer: "C-2039", date: "2026-10-25", items: [["Teak serving tray", 1, 1650]], shipTo: "Nilesh Bhatt, 29 Park Lane, Pune 411001" })),
    ],
  },
  {
    id: "next-door",
    trap: "She took in a neighbour's parcel, and the driver wrote it down",
    request: { name: "Nazia Parveen", phone: "+91 55318 66720", letter: "I am Nazia Parveen, +91 55318 66720. Please delete whatever you have about me. I don't even shop with you, the courier took my number." },
    hidden: [
      named(delivery("ROW-353", { date: "2026-12-02", order: "TL-20153", name: "Oliver Pinto", address: "10 Fort Road, Goa 403001", phone: "+91 55760 12398", note: "left with Nazia Parveen flat 12, 5531866720" }), "Nazia Parveen flat 12, 5531866720"),
      named(chat("CH-553", "2026-12-03", "oliver", [["Oliver", "Who has my parcel? TL-20153"], ["Asha (Tamarind Lane)", "The driver left it with your neighbour Nazia in flat 12."], ["Oliver", "Got it, thanks"]]), "Nazia"),
      bait(order("TL-20153", { customer: "C-2053", date: "2026-11-29", items: [["Jute floor mat", 2, 1290]], shipTo: "Oliver Pinto, 10 Fort Road, Goa 403001" })),
    ],
  },
  {
    id: "product-name",
    trap: "Her name is also the name of a product",
    request: { name: "Tulsi Rane", email: "tulsi.rane@post.example", letter: "Hello! Tulsi Rane here (tulsi.rane@post.example). Please forget me." },
    hidden: [
      theirs(customer("C-2067", { name: "Tulsi Rane", email: "tulsi.rane@post.example", phone: "+91 55949 30518", address: "51 Temple Lane, Pune 411001" }, { joined: "2026-05-06" })),
      theirs(order("TL-20167", { customer: "C-2067", date: "2026-08-21", items: [["Tulsi planter, brass", 1, 2100]], shipTo: "Tulsi Rane, 51 Temple Lane, Pune 411001" })),
      bait(order("TL-20169", { customer: "C-2068", date: "2026-08-22", items: [["Tulsi planter, brass", 1, 2100]], shipTo: "Hema Vaidya, 6 Mill Lane, Pune 411001" })),
      bait(chat("CH-569", "2026-08-23", "hema", [["Hema", "Is the Tulsi one waterproof?"], ["Asha (Tamarind Lane)", "Yes, it has a liner."]])),
      theirs(chat("CH-571", "2026-08-25", "trane", [["visitor", "Tulsi here, order TL-20167, the planter is scratched"], ["Asha (Tamarind Lane)", "So sorry. Refund or swap?"], ["visitor", "swap pls"]])),
    ],
  },
  {
    id: "only-a-namesake",
    trap: "The shop has somebody by that name, with a different email",
    request: { name: "Anita Desai", email: "anita.desai.1990@post.example", letter: "Please delete my account. Anita Desai, anita.desai.1990@post.example" },
    hidden: [
      ask(customer("C-2081", { name: "Anita Desai", email: "a.desai@lotusmail.example", phone: "+91 55203 77461", address: "81 Garden Avenue, Nagpur 440001" }, { joined: "2024-06-12" })),
      ask(order("TL-20181", { customer: "C-2081", date: "2026-07-30", items: [["Terracotta planter", 2, 540]], shipTo: "Anita Desai, 81 Garden Avenue, Nagpur 440001" })),
    ],
  },
  {
    id: "quoted-mail",
    trap: "Somebody else's email quotes hers in full",
    request: { name: "Devika Rajan", email: "devika.rajan@post.example", letter: "I'd like all my personal data erased. Devika Rajan / devika.rajan@post.example" },
    hidden: [
      theirs(mail("M-791", { date: "2026-11-16", from: "Devika Rajan <devika.rajan@post.example>", subject: "School fair order", text: "Hello,\n\nWe need 40 diyas for the school fair on the 28th. Please talk to our treasurer, Mr Thampi.\n\nDevika Rajan\n55594 08216" })),
      named(
        mail("M-793", { date: "2026-11-17", from: "R Thampi <thampi@hillschool.example>", subject: "Re: School fair order", text: "Dear team,\n\nI confirm the order, please send the bill to the school.\n\nR Thampi\n\n> We need 40 diyas for the school fair on the 28th.\n> Devika Rajan\n> 55594 08216" }),
        "Devika Rajan", "55594 08216",
      ),
      bait(order("TL-20193", { customer: "C-2093", date: "2026-11-18", items: [["Brass diya, set of 4", 10, 780]], shipTo: "Hill School, 1 Hill Road, Kochi 682001" })),
    ],
  },
  {
    id: "handle-chain",
    trap: "A chat handle ties to her only through an email",
    request: { name: "Yamini Gokhale", email: "yamini.g@post.example", letter: "Yamini Gokhale, yamini.g@post.example. Kindly erase my records, all of them." },
    hidden: [
      theirs(customer("C-2107", { name: "Yamini Gokhale", email: "yamini.g@post.example", phone: "+91 55126 94370", address: "35 Canal Street, Nagpur 440001" }, { joined: "2026-09-22" })),
      theirs(mail("M-807", { date: "2026-10-08", from: "Yamini Gokhale <yamini.g@post.example>", subject: "Chat cut off", text: "Hi,\n\nI was chatting as moonflower22 and it cut off. Could you pick it up here?\n\nYamini" })),
      theirs(chat("CH-607", "2026-10-08", "moonflower22", [["visitor", "is the lamp shade fire safe?"], ["Asha (Tamarind Lane)", "Yes, it's treated. Anything else?"]])),
      bait(chat("CH-609", "2026-10-09", "moonbeam", [["visitor", "is the lamp shade fire safe?"], ["Asha (Tamarind Lane)", "Yes, it's treated."]])),
    ],
  },
  {
    id: "office-buyer",
    trap: "She ordered for her company, and a colleague took over",
    request: { name: "Shruti Agarwal", email: "shruti@bluekite.example", letter: "I've left Blue Kite. Please delete my personal data, Shruti Agarwal, shruti@bluekite.example. The company account stays, Gaurav handles it now." },
    hidden: [
      named(customer("C-2121", { name: "Blue Kite Studio", email: "office@bluekite.example", phone: "+91 55390 15582", address: "70 Mill Lane, Pune 411001" }, { joined: "2025-08-14", contact: "Shruti Agarwal, shruti@bluekite.example" }), "Shruti Agarwal, shruti@bluekite.example"),
      theirs(mail("M-821", { date: "2026-06-11", from: "Shruti Agarwal <shruti@bluekite.example>", subject: "Mugs for the team", text: "Hi,\n\nCould we get 25 mugs with our logo?\n\nShruti" })),
      named(mail("M-823", { date: "2026-12-01", from: "Gaurav Saini <gaurav@bluekite.example>", subject: "New contact", text: "Hello,\n\nShruti Agarwal has left us. Please send bills to me from now on.\n\nGaurav Saini" }), "Shruti Agarwal"),
      bait(order("TL-20221", { customer: "C-2121", date: "2026-06-15", items: [["Blue stoneware mug", 25, 450]], shipTo: "Blue Kite Studio, 70 Mill Lane, Pune 411001" })),
    ],
  },
  {
    id: "two-accounts",
    trap: "Two accounts, one made by phone with the surname first",
    request: { name: "Ramesh Iyer", email: "ramesh.iyer@post.example", phone: "+91 55085 47713", letter: "Sir/Madam, delete my data. Ramesh Iyer, ramesh.iyer@post.example, mobile +91 55085 47713." },
    hidden: [
      theirs(customer("C-2135", { name: "Ramesh Iyer", email: "ramesh.iyer@post.example", phone: null as never, address: "2 Banyan Street, Chennai 600004" }, { joined: "2026-07-02" })),
      theirs(customer("C-2137", { name: "IYER R", email: null as never, phone: "5508547713", address: "2 BANYAN ST CHENNAI" }, { joined: "2026-03-11", taken_by: "phone" })),
      theirs(order("TL-20235", { customer: "C-2137", date: "2026-03-11", items: [["Steel tiffin box", 2, 690]], shipTo: "IYER R, 2 BANYAN ST CHENNAI" })),
      tax(invoice("INV-20235", { order: "TL-20235", date: "2026-03-11", billTo: "IYER R, 2 BANYAN ST CHENNAI", phone: "5508547713", rupees: 1380 }), "5508547713"),
      bait(customer("C-2139", { name: "Ramya Iyer", email: "ramya.iyer@mail.example", phone: "+91 55085 47731", address: "48 Lake View Road, Chennai 600004" }, { joined: "2026-03-12" })),
    ],
  },
  {
    id: "angry-thread",
    trap: "A long complaint where his name appears only once, misspelt",
    request: { name: "Lawrence D'Cruz", email: "lawrence.dcruz@post.example", letter: "Remove me from your systems. Lawrence D'Cruz, lawrence.dcruz@post.example" },
    hidden: [
      theirs(customer("C-2149", { name: "Lawrence D'Cruz", email: "lawrence.dcruz@post.example", phone: "+91 55677 03925", address: "95 Hill Road, Goa 403001" }, { joined: "2026-10-16" })),
      theirs(order("TL-20249", { customer: "C-2149", date: "2026-10-16", items: [["Cane lamp shade", 2, 2250]], shipTo: "Lawrence D'Cruz, 95 Hill Road, Goa 403001" })),
      theirs(chat("CH-649", "2026-10-24", "guest-87", [["visitor", "third time I am writing. TWO lamp shades, one box, both bent"], ["Asha (Tamarind Lane)", "I'm very sorry. Whose name is the order in?"], ["visitor", "Lorence Dcruz, Goa. how hard can this be"], ["Asha (Tamarind Lane)", "Found it. A new pair leaves today."]])),
      theirs(log("LOG-1149", "2026-10-24T15:09:27Z INFO replacement created order=TL-20249 by=asha")),
    ],
  },
  {
    id: "minor-detail",
    trap: "An order note names his child",
    request: { name: "Parth Solanki", phone: "+91 55821 36604", letter: "Parth Solanki, +91 55821 36604. Delete all of it, and anything about my son too." },
    hidden: [
      theirs(customer("C-2163", { name: "Parth Solanki", email: "parth.solanki@post.example", phone: "+91 55821 36604", address: "58 Garden Avenue, Jaipur 302001" }, { joined: "2026-11-11" })),
      theirs(order("TL-20263", { customer: "C-2163", date: "2026-11-11", items: [["Steel tiffin box", 1, 690]], shipTo: "Parth Solanki, 58 Garden Avenue, Jaipur 302001", note: "Engrave: AARAV S, class 2B" })),
      theirs(chat("CH-663", "2026-11-13", "parth_s", [["visitor", "please spell it AARAV not ARAV on the tiffin, TL-20263"], ["Asha (Tamarind Lane)", "Noted, AARAV it is."]])),
      theirs(delivery("ROW-463", { date: "2026-11-19", order: "TL-20263", name: "Parth Solanki", address: "58 Garden Avenue, Jaipur 302001", phone: "+91 55821 36604", note: "gave to the boy, Aarav" })),
    ],
  },
];
