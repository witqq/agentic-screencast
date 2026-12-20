// Preserve signs, percentages and separators between digits before comparing words.
export function words(text:string) {
  const line=text.normalize("NFC").toLowerCase().replaceAll("ё","е").replaceAll("\u0301","");
  if(!/[\p{L}\p{N}]/u.test(line))return undefined;
  return line.match(/[\p{L}\p{M}\p{N}]+|[\p{S}%‰*#]|[-–—](?=\s*\d)|[.,:/](?=\d)|(?<=\d)[.,:/](?=\s*\d)/gu)?.join(" ");
}

// Разрешаем только целые числа, когда их полная словесная запись совпала с исходным текстом.
function cardinal(value: number, female = false) {
  const ones = ['', female ? 'одна' : 'один', female ? 'две' : 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
  const teens = ['десять','одиннадцать','двенадцать','тринадцать','четырнадцать','пятнадцать','шестнадцать','семнадцать','восемнадцать','девятнадцать'];
  const tens = ['', '', 'двадцать','тридцать','сорок','пятьдесят','шестьдесят','семьдесят','восемьдесят','девяносто'];
  const hundreds = ['', 'сто','двести','триста','четыреста','пятьсот','шестьсот','семьсот','восемьсот','девятьсот'];
  const k = Math.floor(value/1000);
  const x = value%100;
  const factor = k===1 ? 'одна тысяча' : k>1 ? (k===2?'две':ones[k])+' '+(k<5?'тысячи':'тысяч') : '';
  return [factor,hundreds[Math.floor(value%1000/100)],x>=10&&x<=19 ? teens[x-10] : [tens[Math.floor(x/10)],ones[x%10]].filter(Boolean).join(' ')].filter(Boolean).join(' ') || 'ноль';
}

export function sameSpeech(text: string, transcript: string) {
  const expected = words(text);
  const actual = words(transcript);
  if (!expected || !actual) return false;
  if (actual===expected) return true;
  if (/\d[^\p{L}\p{N}]+\d/u.test(transcript)) return false;
  let offsets = new Set([0]);
  const parts = expected.split(' ');
  for (const token of actual.split(' ')) {
    const variants = new Set([token]);
    if (/^(0|[1-9]\d{0,3})$/.test(token)) {
      for (const f of [true,false]) {
        const name = cardinal(+token,f);
        variants.add(name);
        if(name.endsWith('одна'))variants.add(name.slice(0,-4)+'одну');
        if (name.startsWith('одна тысяча')) {
          variants.add(name.slice(5));
          variants.add(name.replace('одна тысяча','одну тысячу'));
          variants.add(name.replace('одна тысяча','тысячу'));
        }
      }
    }
    const next = new Set<number>();
    for(const n of offsets) for(const v of variants) {
      const phrase=v.split(' ');
      if(phrase.every((w,i)=>w===parts[n+i]))next.add(n+phrase.length);
    }
    if(!next.size)return false;
    offsets=next;
  }
  return offsets.has(parts.length);
}
