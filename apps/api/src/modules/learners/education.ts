import {z} from 'zod';
import {text} from '../../shared';
import {schoolSubjects} from '../teachers/details';
const common={institutionName:text(160),subjects:schoolSubjects};
export const learnerEducation=z.discriminatedUnion('stage',[
 z.object({...common,stage:z.literal('EARLY_YEARS'),level:z.enum(['NURSERY','KG1','KG2'])}).strict(),
 z.object({...common,stage:z.literal('SCHOOL'),grade:z.number().int().min(1).max(12),board:text(80).transform(v=>v.toUpperCase())}).strict(),
 z.object({...common,stage:z.literal('COLLEGE'),courseName:text(160),university:text(160),studyYear:z.number().int().min(1).max(10)}).strict(),
]);
export function educationData(e:z.infer<typeof learnerEducation>) {
 return {educationStage:e.stage,schoolName:e.institutionName,schoolSubjects:e.subjects,grade:e.stage==='SCHOOL'?e.grade:null,board:e.stage==='SCHOOL'?e.board:null,earlyYearsLevel:e.stage==='EARLY_YEARS'?e.level:null,courseName:e.stage==='COLLEGE'?e.courseName:null,university:e.stage==='COLLEGE'?e.university:null,studyYear:e.stage==='COLLEGE'?e.studyYear:null};
}
