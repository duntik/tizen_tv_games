// Dev-time cross-check of countries.src.txt against independent npm data (not shipped).
var fs=require('fs');var wc=require('world-countries');var iso=require('i18n-iso-countries');
var ru=require('i18n-iso-countries/langs/ru.json').countries;var fi=require('flag-icons/country.json');
var rows=fs.readFileSync(__dirname+'/countries.src.txt','utf8').split('\n').filter(function(l){return l&&l[0]!=='#'}).map(function(l){return l.split('|')});
var by={};rows.forEach(function(r){if(by[r[0]])console.log('DUP',r[0]);by[r[0]]=r});
var un=wc.filter(function(c){return c.unMember});
console.log('rows',rows.length,'UN in world-countries',un.length);
un.forEach(function(c){if(!by[c.cca2])console.log('MISSING',c.cca2,c.name.common)});
rows.forEach(function(r){var c=wc.filter(function(x){return x.cca2===r[0]})[0];if(!c||!c.unMember)console.log('NOT UN',r[0]);
 var reg={Europe:'europe',Asia:'asia',Africa:'africa',Americas:'america',Oceania:'oceania'}[c.region];
 var f=fi.filter(function(x){return x.code===r[0].toLowerCase()})[0];
 var r2=[].concat(ru[r[0]])[0];
 console.log([r[0],r[1],(r2===r[1]?'=':'<'+r2+'>')+(c.translations.rus.common===r[1]?'=':'<'+c.translations.rus.common+'>'),r[2],c.capital.join('/'),f&&f.capital!==c.capital[0]?'{fi:'+f.capital+'}':'',reg===r[3]?'':'REGION '+c.region+'/'+c.subregion,r[4]].join(' | '));
});
