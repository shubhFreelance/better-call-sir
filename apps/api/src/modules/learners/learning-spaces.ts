import type { Child } from '@prisma/client';
import {z} from 'zod';
import {DB,fail,text} from '../../shared';
import {subjectSchema} from '../../coverage';
export const subjectSpace=z.object({subject:subjectSchema,language:z.enum(['English','Hindi']).optional(),learningPreferences:text(500).optional()}).strict();
export const spacesSchema=z.array(subjectSpace).max(20).refine(spaces=>new Set(spaces.map(s=>s.subject.toLowerCase())).size===spaces.length,'You cannot change the subject because you have already created a space for it.');
export async function learnerSpaces(db:DB,child:Child) {
 if(child.learningSpaces!==null)return spacesSchema.parse(child.learningSpaces);
 const progress=child.studentAccountId?await db.onboardingProgress.findUnique({where:{accountId_kind:{accountId:child.studentAccountId,kind:'STUDENT'}}}):null;
 const draft=progress?.draft as {spaces?:unknown;subjects?:string[];language?:string;learningPreferences?:string}|undefined;
 if(draft?.spaces)return spacesSchema.parse(draft.spaces);
 return spacesSchema.parse((draft?.subjects||[]).map(subject=>({subject,...(draft?.language?{language:draft.language}:{}),...(draft?.learningPreferences?{learningPreferences:draft.learningPreferences}:{})})));
}
export async function requireLearningSpace(db:DB,child:Child,subject?:string) {
 const space=subject?(await learnerSpaces(db,child)).find(space=>space.subject.toLowerCase()===subject.toLowerCase()):undefined;
 if(!space)fail(409,'LEARNING_SPACE_REQUIRED','Create a subject space and select it before searching for a teacher or sending an enquiry.');
 return space;
}

/** Saves a learner's subject spaces and keeps a linked student's setup draft in step. */
export async function storeSpaces(db:DB,child:Child,spaces:z.infer<typeof spacesSchema>){
 const updated=await db.child.update({where:{id:child.id},data:{learningSpaces:spaces,learningSpacesVersion:{increment:1}}});
 if(child.studentAccountId){const progress=await db.onboardingProgress.findUnique({where:{accountId_kind:{accountId:child.studentAccountId,kind:'STUDENT'}}});if(progress)await db.onboardingProgress.update({where:{id:progress.id},data:{draft:{...(progress.draft as object),spaces,subjects:spaces.map(s=>s.subject)},version:{increment:1}}});}
 return updated;
}

export function legacyChild<T extends {learningSpaces:unknown;learningSpacesVersion:number}>({learningSpaces,learningSpacesVersion,...child}:T){return child;}
