// Fills a sample shop with other people's records, the same way for the same seed.
import { chat, customer, delivery, invoice, log, mail, order, type Contact, type Item } from "./build.ts";
import type { ShopRecord } from "./systems.ts";

/** A small seeded random number generator (mulberry32). */
export function seeded(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T>(list: readonly T[]): T => list[int(0, list.length - 1)] as T;
  return { next, int, pick };
}

const FIRST = ["Aditi", "Rohan", "Meera", "Farhan", "Nisha", "Karan", "Divya", "Imran", "Lakshmi", "Joseph", "Sneha", "Vikram", "Tara", "Harpreet", "Gauri", "Nikhil", "Zoya", "Suresh", "Ananya", "Dev", "Maria", "Pooja", "Arvind", "Leela", "Kabir", "Ritu", "Samir", "Usha"];
const LAST = ["Sharma", "Iyer", "Khan", "Patel", "D'Souza", "Singh", "Nair", "Reddy", "Bose", "Kulkarni", "Gill", "Menon", "Shah", "Das", "Pillai", "Joshi", "Thomas", "Chawla"];
const STREET = ["Banyan Street", "Lake View Road", "Station Road", "Temple Lane", "Hill Road", "Garden Avenue", "Canal Street", "Mill Lane", "Fort Road", "Park Lane"];
const CITY = ["Pune 411001", "Chennai 600004", "Kochi 682001", "Jaipur 302001", "Mysuru 570001", "Nagpur 440001", "Indore 452001", "Goa 403001"];
const ITEMS: Item[] = [
  ["Blue stoneware mug", 2, 450], ["Jute floor mat", 1, 1290], ["Brass diya, set of 4", 1, 780], ["Block print cushion cover", 3, 360],
  ["Teak serving tray", 1, 1650], ["Terracotta planter", 2, 540], ["Cotton throw", 1, 1890], ["Cane lamp shade", 1, 2250], ["Steel tiffin box", 1, 690],
];
const DRIVER = ["", "", "left with the guard", "called twice, delivered", "ring the bell twice", "paid by UPI", "second floor, no lift"];

const pad = (n: number, width: number) => String(n).padStart(width, "0");

export type OtherPerson = Contact & { id: string; orders: string[] };

export function background(seed: number, people = 22): { records: ShopRecord[]; people: OtherPerson[] } {
  const r = seeded(seed);
  const records: ShopRecord[] = [];
  const others: OtherPerson[] = [];
  const used = new Set<string>();
  // Only even numbers, so the test people and a visitor's own records can take odd ones in the same range.
  let orderNo = 20100 + r.int(0, 10) * 2;
  let logNo = 1000;
  let rowNo = 300;
  let chatNo = 500;
  let mailNo = 700;
  const day = () => `2026-${pad(r.int(7, 12), 2)}-${pad(r.int(1, 28), 2)}`;
  const clock = () => `${pad(r.int(8, 21), 2)}:${pad(r.int(0, 59), 2)}:${pad(r.int(0, 59), 2)}`;

  while (others.length < people) {
    const first = r.pick(FIRST);
    const last = r.pick(LAST);
    const name = `${first} ${last}`;
    if (used.has(name)) continue;
    used.add(name);
    const id = `C-${2000 + others.length * 14 + r.int(0, 6) * 2}`;
    const handle = `${first}.${last.replace("'", "")}${r.int(1, 99)}`.toLowerCase();
    // No Indian mobile number starts with 5, so none of these can be a real person's.
    const phone = `+91 5${pad(r.int(0, 9999), 4)} ${pad(r.int(0, 99999), 5)}`;
    const address = `${r.int(1, 240)} ${r.pick(STREET)}, ${r.pick(CITY)}`;
    const person: OtherPerson = { id, name, email: `${handle}@mail.example`, phone, address, orders: [] };
    others.push(person);
    records.push(customer(id, person, { joined: day() }));

    for (let n = r.int(1, 2); n > 0; n--) {
      const no = `TL-${(orderNo += 2)}`;
      const item = r.pick(ITEMS);
      const date = day();
      person.orders.push(no);
      records.push(order(no, { customer: id, date, items: [item], shipTo: `${name}, ${address}` }));
      if (r.next() < 0.5) records.push(invoice(`INV-${no.slice(3)}`, { order: no, date, billTo: `${name}, ${address}`, phone, rupees: item[1] * item[2] }));
      records.push(delivery(`ROW-${(rowNo += 2)}`, { date, order: no, name, address, phone, note: r.pick(DRIVER) }));
      records.push(log(`LOG-${(logNo += 2)}`, `${date}T${clock()}Z INFO checkout order=${no} customer=${id} status=paid`));
    }
    if (r.next() < 0.6) records.push(log(`LOG-${(logNo += 2)}`, `${day()}T${clock()}Z INFO login user=${id} email=${person.email} ok`));
    if (r.next() < 0.45) {
      records.push(
        chat(`CH-${(chatNo += 2)}`, day(), first.toLowerCase(), [
          [first, r.pick([`Hi, where is order ${person.orders[0]}?`, "Do the mugs go in the microwave?", `Can I change the address on ${person.orders[0]}?`, "Is the cane lamp back in stock?"])],
          ["Asha (Tamarind Lane)", r.pick(["Let me check that for you.", "Yes, they do.", "It leaves our store tomorrow.", "It should be back next week."])],
          [first, r.pick(["Thanks!", "Great, thank you.", "ok thanks", "Perfect."])],
        ]),
      );
    }
    if (r.next() < 0.45) {
      records.push(
        mail(`M-${(mailNo += 2)}`, {
          date: day(),
          from: `${name} <${person.email}>`,
          subject: r.pick([`Order ${person.orders[0]}`, "Question about a return", "Bulk order for our office", "Lovely packaging"]),
          text: `Hello,\n\n${r.pick(["Could you tell me when this will arrive?", "One of the pieces has a small chip. Can I exchange it?", "Do you give a discount on twenty or more?", "Just a note to say the parcel was packed beautifully."])}\n\n${name}\n${r.next() < 0.5 ? phone : ""}`.trimEnd(),
        }),
      );
    }
  }
  return { records, people: others };
}
