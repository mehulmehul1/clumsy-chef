let book, entries={}
export function bind(t){book=t;try{entries=JSON.parse(t.account.record||'{}')}catch{entries={}}}
export const prefs={getItem(k){return entries[k]??null},setItem(k,v){entries[k]=v;if(book)book.account.record=JSON.stringify(entries)}}
