import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFarmerContext } from '../src/lib/farmer.ts';
import { acceptClassification } from '../src/lib/classifier-policy.ts';
test('only the current profile explicit name confirmation supplies an AI name',()=>{
 assert.equal(buildFarmerContext({id:'alice',name:'Example'}).name,undefined);
 assert.equal(buildFarmerContext({id:'bob',name:'Example',nameConfirmedBy:'alice'}).name,undefined);
 assert.equal(buildFarmerContext({id:'alice',name:' Saved name ',nameConfirmedBy:'alice'}).name,'Saved name');
 assert.equal(buildFarmerContext({id:'alice',name:' ',nameConfirmedBy:'alice'}).name,undefined);
});
test('classifier abstains for unsuitable images, uncertain scores and crop disagreement',()=>{
 const top=[{classId:'Tomato___healthy',score:.99}];
 assert.equal(acceptClassification(top,{suitable:false,crop:'Tomato'}),false);
 assert.equal(acceptClassification(top,{suitable:true,crop:'Potato'}),false);
 assert.equal(acceptClassification([{...top[0],score:.6}],{suitable:true,crop:'Tomato'}),false);
 assert.equal(acceptClassification([{...top[0],score:NaN}],{suitable:true,crop:'Tomato'}),false);
 assert.equal(acceptClassification(top,{suitable:true,crop:'Tomato'}),true);
});
