import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newestPublished,newestKey,currentFeatured,nextFeatured,FEATURED_INTERVAL_MS} from '../src/lib/featuredRotation.mjs';
const a={id:'a',publishedAt:'2026-11-01',featured:true},b={id:'b',publishedAt:'2026-11-02'},c={id:'c',publishedAt:'2026-11-03'};
test('newest publication wins over old manually featured flag; input remains unchanged',()=>{const original=[a,c,b];assert.deepEqual(newestPublished(original),[c,b,a]);assert.deepEqual(original,[a,c,b]);});
test('rotation progresses newest to oldest and wraps',()=>{const clips=[c,b,a];let cursor=null;for(const expected of [c,b,a,c]){assert.equal(currentFeatured(clips,cursor),expected);cursor=nextFeatured(clips,expected.id);}assert.equal(FEATURED_INTERVAL_MS,15000);});
test('new publication resets automatic selection',()=>{assert.equal(currentFeatured([c,b,a],nextFeatured([b,a],b.id)),c);});
test('removed clip falls back to newest; empty and single lists safe',()=>{assert.equal(currentFeatured([c,a],{key:newestKey([c,a]),id:b.id}),c);assert.equal(nextFeatured([],a.id),null);assert.equal(currentFeatured([],null),undefined);assert.equal(nextFeatured([a],a.id).id,a.id);});
