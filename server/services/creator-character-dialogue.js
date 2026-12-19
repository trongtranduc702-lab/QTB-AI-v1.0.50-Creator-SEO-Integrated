'use strict';

const speakerPrefix = /^(Kim|Dẫn|Người kể|Narrator|旁白)\s*:\s*/iu;

function parseDialogue(raw) {
  let text = '';
  let marked = false;
  const speakers = [];
  for (const rawLine of raw.split(/\r?\n/u)) {
    const line = rawLine.trim().normalize('NFC');
    const prefix = speakerPrefix.exec(line);
    marked ||= Boolean(prefix);
    const content = line.slice(prefix?.[0].length || 0).trim();
    if (!content) continue;
    if (text) text += '\n';
    const from = text.length;
    text += content;
    speakers.push({from,to:text.length,role:prefix?.[1].toLowerCase() === 'kim' ? 'kim' : 'narrator'});
  }
  return {text,speakers,marked};
}

function alignedCharacters(alignment, text, seconds) {
  const {characters,character_start_times_seconds:starts,character_end_times_seconds:ends} = alignment || {};
  if (!Array.isArray(characters) || !Array.isArray(starts) || !Array.isArray(ends) ||
      characters.length !== starts.length || starts.length !== ends.length ||
      characters.join('').replace(/\s/gu,' ') !== text.replace(/\s/gu,' ')) return null;
  let offset = 0;
  let previous = 0;
  const result = [];
  for (const [index,char] of characters.entries()) {
    const start = starts[index];
    const end = ends[index];
    if (typeof char !== 'string' || !char.length || !Number.isFinite(start) || !Number.isFinite(end) ||
        start < previous || end < start || end > seconds + 0.12) return null;
    result.push({char,offset,start:Math.min(start,seconds),end:Math.min(end,seconds)});
    previous = start;
    offset += char.length;
  }
  return result;
}

module.exports = {parseDialogue, alignedCharacters};
