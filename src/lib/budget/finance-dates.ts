/** Calendar dates follow the studio's timezone, independent of the server host. */
export function studioToday(now=new Date()){
 return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Indiana/Indianapolis",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
}
export function calendarDaysAfter(day:string,days:number){
 const date=new Date(`${day}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);
}
