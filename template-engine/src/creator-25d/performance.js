const words = new Intl.Segmenter('und',{granularity:'word'});
const closedMouth = {open:0,width:8};

function atOrBefore(rows, time, key) {
  let first = 0;
  let end = rows.length;
  while (first < end) {
    const middle = (first + end) >>> 1;
    if (rows[middle][key] <= time) first = middle + 1;
    else end = middle;
  }
  return first - 1;
}

function shapeFor(char) {
  const base = char.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
  if (/[bmp]/u.test(base)) return closedMouth;
  if (/[ouwq]/u.test(base)) return {open:0.79,width:6};
  if (/[eiy]/u.test(base)) return {open:0.43,width:14};
  if (/a/u.test(base)) return {open:0.97,width:11};
  return {open:0.45,width:9};
}

const actionWords = {
  gaze: /(?:viên đá|quả cầu|gemstone|crystal|\bgem\b|宝石)/iu,
  touch: /(?:chạm|nhấn|bấm|\bpress(?:es)?\b|\btouch(?:es)?\b|触碰|按下)/iu,
  light: /(?:phát sáng|bừng sáng|sáng lên|\bglows?\b|lights? up|发光)/iu,
  portal: /(?:hố đen|black hole|黑洞)/iu,
  orbit: /(?:khỏi quỹ đạo|ngoài quỹ đạo|ra ngoài|vũ trụ|\borbit\b|outer space|太空|轨道)/iu,
};

function emotionFor(line) {
  if (/(?:tuyệt quá|thấy rồi|hay quá|thành công|great|found it|太好了)/iu.test(line)) return 'smile';
  if (/(?:[!?！？]|bất ngờ|không ngờ|惊讶)/u.test(line)) return 'surprise';
  if (/(?:cẩn thận|chú ý|tập trung|careful|小心)/iu.test(line)) return 'focus';
  return null;
}

export function preparePerformance(text, dialogue) {
  if (!dialogue) return null;
  const {speakers,seconds,characters} = dialogue;
  const timeline = characters || Array.from(text).reduce((rows,char) => {
    const offset = rows.length ? rows.at(-1).offset + rows.at(-1).char.length : 0;
    rows.push({char,offset,start:offset * seconds / text.length,end:(offset + char.length) * seconds / text.length});
    return rows;
  },[]);
  const startAt = offset => timeline[Math.max(0,atOrBefore(timeline,offset,'offset'))]?.start ?? 0;
  const endAt = offset => timeline[Math.max(0,atOrBefore(timeline,offset-1,'offset'))]?.end ?? seconds;
  const cues = {};
  for (const [cue,pattern] of Object.entries(actionWords)) {
    const found = pattern.exec(text);
    if (found) cues[cue] = startAt(found.index);
  }
  const captions = [];
  const mouth = [];
  const kimLines = [];
  for (const {from,to,role} of speakers) {
    const line = text.slice(from,to);
    const tokens = [...words.segment(line)].filter(token=>token.isWordLike);
    if (!tokens.length) {
      captions.push({start:startAt(from),end:endAt(to),lines:[line]});
      continue;
    }
    let first = 0;
    for (let index=0; index<tokens.length; index++) {
      const next = tokens[index+1];
      const end = next?.index ?? line.length;
      const start = first === 0 ? 0 : tokens[first].index;
      const content = line.slice(start,end).trim();
      if (next && index-first < 3 && content.length + next.segment.length < 31 && !/[.!?。！？…]$/u.test(content)) continue;
      captions.push({start:startAt(from+start),end:endAt(from+start+line.slice(start,end).trimEnd().length),lines:[content]});
      first=index+1;
    }
    if (role !== 'kim') continue;
    kimLines.push({start:startAt(from),end:endAt(to),emotion:emotionFor(line)});
    for (let index=Math.max(0,atOrBefore(timeline,from,'offset')); index<timeline.length && timeline[index].offset<to; index++) {
      const {char,offset,start,end} = timeline[index];
      if (offset>=from && end>start && /[\p{L}\p{N}]/u.test(char)) mouth.push({start,end,...shapeFor(char)});
    }
  }
  return {captions,mouth,kimLines,cues};
}

export function samplePerformance(performance, second) {
  if (!performance) return {mouth:null,accent:0,gaze:0,emotion:null,lines:[]};
  const {captions,mouth,kimLines,cues} = performance;
  const caption = captions[atOrBefore(captions,second,'start')];
  const glyphIndex = atOrBefore(mouth,second,'start');
  const glyph = mouth[glyphIndex];
  const speech = kimLines[atOrBefore(kimLines,second,'start')];
  const emphasis = Math.min(Math.abs(second-(cues.light ?? Infinity)),Math.abs(second-(cues.portal ?? Infinity)));
  const pulse = emphasis < 0.34 ? Math.cos(emphasis*Math.PI/0.68)**2 : 0;
  const gaze = Math.abs(second-cues.gaze)<0.65 ? Math.cos((second-cues.gaze)*Math.PI/1.3)**2 : 0;
  const speaking = speech && second < speech.end;
  let expression = speaking ? closedMouth : null;
  if (expression && glyph && second < glyph.end) {
    const next = mouth[glyphIndex+1];
    const tail = Math.min(1,(glyph.end-second)/0.04);
    const nextShape = next && next.start-glyph.end < 0.018 ? next : closedMouth;
    expression = {open:glyph.open*tail+nextShape.open*(1-tail),width:glyph.width*tail+nextShape.width*(1-tail)};
  }
  return {mouth:expression,accent:pulse,gaze,emotion:speaking?speech.emotion:null,lines:caption && second < caption.end+0.12 ? caption.lines : []};
}
