'use strict';

const catalog = require('../../public/data/creator-skill-templates.json');
const templates = new Map(catalog.templates.map(template => [template.id, template]));

function get(id) {
  return templates.get(id);
}

function list() {
  return [...templates.values()].map(template => ({
    ...template,
    kind:'skill',
    sourceName:catalog.sources[template.source].name,
    max_seconds:180,
    preview:template.visualArts?'/videos/creator-visual-arts/'+template.id.slice(6)+'.mp4':'/images/creator-skill-previews/'+template.id.slice(6)+'.jpg',
    ...(template.visualArts?{poster:'/images/creator-skill-previews/'+template.id.slice(6)+'.jpg'}:{}),
  }));
}

module.exports = {get, list};
