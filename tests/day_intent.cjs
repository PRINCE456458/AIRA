const assert=require("node:assert/strict");
const {parse,day,clock,range,calendarFile}=require("../public/static/day-intent");
const now=new Date(2026,11,31,23,55);
const cmd=s=>parse(s,now);
const cases=[
  ["Aaj kya karna hai?",{kind:"day",date:"2026-12-31"}],
  ["kal ka schedule dikhao",{kind:"day",date:"2027-01-01"}],
  ["my tasks for tomorrow",{kind:"day",date:"2027-01-01"}],
  ["kal shaam 7 baje maths ki yaad dilana",{kind:"reminder",date:"2027-01-01",time:"19:00",title:"maths"}],
  ["Remind me in 10 minutes to drink water",{kind:"reminder",date:"2027-01-01",time:"00:05",title:"drink water"}],
  ["15 minute baad chai ki yaad dilana",{kind:"reminder",date:"2027-01-01",time:"00:10",title:"chai"}],
  ["kal subah 10 baje physics viva calendar mein daal do",{kind:"event",title:"physics viva",date:"2027-01-01",time:"10:00"}],
  ["Schedule a meeting with Aman tomorrow at 2pm",{kind:"event",title:"meeting with Aman",date:"2027-01-01",time:"14:00"}],
  ["Add task bio viva kal",{kind:"task",title:"bio viva",date:"2027-01-01",time:""}],
  ["aaj lunch pe ₹120 kharch hue",{kind:"expense",title:"lunch",category:"Food",amount:120,date:"2026-12-31",time:""}],
  ["kal ₹1,200.50 petrol pe kharch kiye",{kind:"expense",title:"petrol",category:"Travel",date:"2026-12-30",amount:1200.5,time:""}],
  ["is mahine kitna kharch hua?",{kind:"ledger",period:"month"}],
  ["How much did I spend this week?",{kind:"ledger",period:"week"}],
  ["yesterday expenses",{kind:"ledger",period:"yesterday"}],
];
for(const [text,expected] of cases)assert.deepEqual(cmd(text),expected,text);
for(const text of ["hello","how do I add a task","what is a reminder","delete a task","don't remind me","remind me every day to exercise","do not add task milk","what is a calendar","I spent 5 hours on a project","send ₹500 to Ankit","pay my bill","write code to add task","my expenses last month","<script>add task</script>","translate remind me to study","show my expense report for 2023","h".repeat(317)+" expenses"])assert.equal(cmd(text),null,text);
for(const text of ["I spent $120","I spent 10k","I spent -20","I spent 125 and 500","I spent ₹1.259","I spent 10,20,3"])assert.equal(cmd(text).amount,undefined,text);
assert.equal(cmd("kal 7 baje maths ki yaad dilana").time,"");
assert.equal(cmd("remind me at 25:64 to go home").time,"");
assert.equal(cmd("remind me on 2026-02-29 at 12:00 to rest").date,"");
assert.equal(cmd("remind me to study on Friday at 2 pm").date,"");
assert.equal(cmd("remind me at 12 am to rest").time,"00:00");
assert.equal(cmd("remind me at 12 pm to rest").time,"12:00");
assert.deepEqual(range("week","2027-01-01"),["2026-12-28","2027-01-01"]);
assert.deepEqual(range("yesterday","2024-03-01"),["2024-02-29","2024-02-29"]);
assert.deepEqual(range("month","2027-02-05"),["2027-02-01","2027-02-05"]);
const ics=calendarFile("safe","पढ़ाई".repeat(15)+", a;b\r\nEND:VEVENT\r\nBAD:yes",now,new Date(+now+600000),true);
assert(ics.includes("BEGIN:VALARM")&&!ics.includes("\r\nBAD:yes"));
assert(ics.split("\r\n").every(line=>Buffer.byteLength(line)<=75));
assert(ics.replace(/\r\n /g,"").includes("\\, a\\;b\\nEND:VEVENT\\nBAD:yes"));
assert(ics.includes("DTSTART:"+now.toISOString().replace(/[-:]/g,"").replace(".000","")));
assert.equal(day(now),"2026-12-31");assert.equal(clock(now),"23:55");
console.log("DAY_COMMANDS passed: local routing, date boundaries, money, ambiguous input, ICS");
