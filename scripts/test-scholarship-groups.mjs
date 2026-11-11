import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorkflowCases } from '../apps/web/src/lib/scholarship-workflow.ts';
import { createDemoDocuments } from '../apps/web/src/lib/scholarship-documents.ts';
import { groupScholarships, scholarshipKey, projectEvidenceBatch, selectStudents, studentPage } from '../apps/web/src/lib/scholarship-groups.ts';

test('one scholarship has one card with full counts; mixed progress stays active', () => {
  const records = createWorkflowCases();
  const groups = groupScholarships(records);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].counts, { before:1, active:4, done:0 });
  assert.equal(groups[0].progress, 'active');
  assert.equal(groups[0].totalAmount, records.reduce((sum, record) => sum + record.amount, 0));
  assert.equal(groupScholarships(records.map(record=>({...record,stage:'received'})))[0].progress,'before');
  assert.equal(groupScholarships(records.map(record=>({...record,stage:'closed'})))[0].progress,'done');
  assert.equal(groupScholarships([{...records[0],stage:'closed'},{...records[1],stage:'received'}])[0].progress,'active');
});
test('stable scholarship identifiers and rounds separate same-name awards', () => {
  const record=createWorkflowCases()[0];
  assert.notEqual(scholarshipKey({...record,scholarshipId:'a'}),scholarshipKey({...record,scholarshipId:'b'}));
  assert.equal(groupScholarships([{...record,scholarshipRound:'1차'},{...record,scholarshipRound:'2차'}]).length,2);
});
test('evidence index excludes trash and cannot link a different applicant',()=>{
  const records=createWorkflowCases();const document=createDemoDocuments()[0];
  const projected=projectEvidenceBatch(records,[{...document,applicant:records[0].id,category:'수상 증빙'},{...document,applicant:records[0].id,category:'지급요청서',deletedAt:'2026-01-01'}]);
  assert.deepEqual(projected[0].submittedDocs,['수상 증빙']);assert.deepEqual(projected[1].submittedDocs,[]);
  assert.notEqual(projected[0],records[0]);
});
test('10,000 students support complete filtering, stable sort and bounded first/last pages',()=>{
  const template=createWorkflowCases()[0];
  const records=Array.from({length:10000},(_,i)=>({...template,id:`S-${i+1}`,studentAlias:`학생 ${i+1}`,studentKey:`ID-${i+1}`,department:i%2?'학과 A':'학과 B',stage:i%2?'closed':'received',amount:i+1}));
  const all={text:'',stage:'',department:'',sort:'id'};
  const sorted=selectStudents(records,all);assert.equal(sorted.length,10000);assert.equal(sorted[9999].id,'S-10000');
  assert.equal(studentPage(sorted,0,50).rows.length,50);const last=studentPage(sorted,9999,50);assert.equal(last.page,199);assert.equal(last.rows[49].id,'S-10000');
  assert.equal(selectStudents(records,{...all,text:'ID-10000'})[0].id,'S-10000');
  assert.equal(selectStudents(records,{...all,stage:'closed',department:'학과 A'}).length,5000);
  assert.equal(selectStudents(records,{...all,sort:'amount'})[0].amount,10000);
  assert.equal(studentPage(sorted,0,10000).rows.length,50);assert.deepEqual(studentPage([],200,25).rows,[]);
  assert.equal(groupScholarships(records)[0].records.length,10000);
});
