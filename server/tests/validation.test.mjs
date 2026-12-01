import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schemas } from '../src/validation.mjs';

const video = `/api/portfolio-media/${'a'.repeat(48)}.mp4`;
const cover = `/api/portfolio-media/${'b'.repeat(48)}.png`;
const entry = { title: 'Independent edit', category: 'Cinematic', ratio: 'landscape', video, cover, rights: true };

test('portfolio validation accepts local upload references and mixed HTTPS links', () => {
  for (const fields of [{video,cover},{video:'https://example.test/edit.mp4',cover},{video,cover:'https://example.test/cover.jpg'},{video:'https://example.test/edit.mp4',cover:'https://example.test/cover.jpg'}]) {
    assert.equal(schemas.portfolioSubmit.safeParse({...entry,...fields}).success,true);
  }
});

test('malformed, unsafe and credential-bearing URLs produce validation failures without throwing', () => {
  for (const value of ['not a URL','https://','http://example.test/video.mp4','javascript:alert(1)','https://user:password@example.test/video.mp4','//example.test/video.mp4','/api/portfolio-media/invalid.mp4','/api/portfolio-media/'+ 'c'.repeat(48)+'.exe']) {
    assert.equal(schemas.portfolioSubmit.safeParse({...entry,video:value}).success,false,value);
    assert.equal(schemas.message.safeParse({text:'Attachment',attachment:value}).success,false,value);
  }
});

test('private upload paths are not accepted for ordinary external attachments', () => {
  assert.equal(schemas.message.safeParse({text:'Attachment',attachment:video}).success,false);
  assert.equal(schemas.project.safeParse({action:'source',url:video}).success,false);
  assert.equal(schemas.message.safeParse({text:'Attachment',attachment:'https://example.test/raw.mp4'}).success,true);
});
