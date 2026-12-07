import {test,expect,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {ids,teachers} from '../../packages/test-fixtures/src';
import {chooseHindi} from '../helpers/hindi';
import {reviewGuardian} from './guardian-journey';

const scienceTeacher='30000000-0000-4000-8000-000000000082',mathsRequest=ids.request;
async function setup(page:Page,mode='completed'){
 const maths={id:mathsRequest,guardianId:ids.guardian,childId:ids.child,subject:'Maths',preferredTeacherId:ids.teacher,discoveryMethod:'MANUAL',status:'OPEN',version:1,mode:'ONLINE',language:'English',locality:'Raipur',budgetPaise:300000,schedule:'Monday 17:00',createdAt:new Date().toISOString()};
 let draft:any={kind:'ENQUIRY',state:mode==='empty'?'DRAFT':'READY',draft:{},version:mode==='empty'?0:5,completedResourceId:mode==='empty'?null:mathsRequest};
 if(mode==='active')draft={...draft,state:'DRAFT',completedResourceId:null,draft:{childId:ids.child,alias:'Karina',subject:'Maths',preferredTeacherId:ids.teacher,discoveryMethod:'MANUAL'}};
 const writes:any[]=[],keys=new Map();let submissions=0;
 let science:any=null;
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname;
  if(path.endsWith('/auth/session'))return route.fulfill({json:{account:{id:ids.guardian,name:'Synthetic guardian',role:'GUARDIAN',verified:true},csrfToken:'synthetic-csrf'}});
  if(path.endsWith('/onboarding/parent'))return route.fulfill({json:{kind:'PARENT',state:'READY',draft:{},version:5,completedResourceId:mathsRequest}});
  if(path.endsWith('/teachers/rohan-verma'))return route.fulfill({json:{...teachers[1],id:scienceTeacher,boards:['CBSE'],grades:[6],demoAvailable:false,lockInDays:null}});
  if(path.endsWith('/children'))return route.fulfill({json:{items:[{id:ids.child,guardianId:ids.guardian,alias:'Karina',grade:6,board:'CBSE',schoolName:'DPS',schoolSubjects:['Maths','Science'],educationStage:'SCHOOL',classLevel:6,enquiryEligible:true}]}});
  if(path.endsWith('/requests/'+mathsRequest))return route.fulfill({json:maths});
  if(science&&path.endsWith('/requests/'+science.id))return route.fulfill({json:science});
  if(path.endsWith('/requests'))return route.fulfill({json:{items:science?[science,maths]:[maths],nextCursor:null}});
  if(path.endsWith('/direct-enquiries'))return route.fulfill({json:{items:[...(science?[{id:'60000000-0000-4000-8000-000000000082',kind:'GUARDIAN',sourceId:science.id,arrangementId:null,status:'PENDING',teacherName:'Rohan Verma',learner:{name:'Karina'},proposal:null}]:[]),{id:'60000000-0000-4000-8000-000000000081',kind:'GUARDIAN',sourceId:mathsRequest,arrangementId:ids.placement,status:'ACCEPTED',teacherName:'Ananya Sharma',learner:{name:'Karina'},proposal:null}],counts:{ACCEPTED:1},nextCursor:null}});
  if(path.endsWith('/tuition-bookings/PLACEMENT/'+ids.placement))return route.fulfill({json:{id:ids.placement,kind:'PLACEMENT',version:2,month:'2026-11',bookingVersion:2,monthlyPaise:300000,familyConfirmed:true,teacherConfirmed:true,confirmed:true,startDate:'2099-11-02',teacherAgreed:true,familyAgreed:true,agreed:true,started:false,paused:false,earliestStartDate:'2026-11-01',latestStartDate:'2027-01-30',closed:mode==='closed',canConfirm:true,proActive:false,canMarkCompleted:false,completions:[]}});
  if(path.includes('/onboarding/enquiry')){
   if(req.method()==='POST'){
    const body=req.postDataJSON(),key=req.headers()['idempotency-key'];writes.push({path,body,key});
    if(keys.has(key))return route.fulfill({status:201,json:keys.get(key)});
    expect(body.expectedVersion).toBe(draft.version);
    if(path.endsWith('/restarts')){draft={...draft,version:draft.version+1,completedResourceId:null,state:'DRAFT',draft:{}};keys.set(key,structuredClone(draft));if(mode==='unknown')return route.abort('failed');}
    if(path.endsWith('/drafts'))draft={...draft,draft:body.draft,version:draft.version+1};
    if(path.endsWith('/completions')){submissions++;science={...maths,...draft.draft,id:'40000000-0000-4000-8000-000000000082',status:'OPEN'};draft={...draft,draft:{},version:draft.version+1,completedResourceId:science.id,state:'READY'};}
   }
   return route.fulfill({status:req.method()==='POST'?201:200,json:draft});
  }
  if(path.endsWith('/consents'))return route.fulfill({status:201,json:{accepted:true}});
  return route.fulfill({status:404,json:{code:'NOT_FOUND',message:'Synthetic route unavailable'}});
 });
 return {writes,getDraft:()=>draft,submissions:()=>submissions};
}
const url='/onboarding/parent?teacher='+scienceTeacher+'&profile=rohan-verma&learner='+ids.child+'&subject=Science';
test('Tuitions sidebar opens subject cards and keeps the dashboard shell while starting a request',async({page})=>{
 const state=await setup(page);await page.goto('/dashboard');const nav=page.getByRole('navigation',{name:'Dashboard',exact:true});await nav.getByRole('link',{name:'Tuitions',exact:true}).click();await expect(page).toHaveURL(/\/dashboard\/tuitions$/);await expect(nav.getByRole('link',{name:'Tuitions',exact:true})).toHaveAttribute('aria-current','page');await expect(page.getByRole('heading',{name:'Your subject enquiries',exact:true})).toBeVisible();await expect(page.getByRole('article',{name:'Maths enquiry',exact:true})).toContainText('Teacher booked for November 2026');await page.screenshot({path:'test-results/tuitions-sidebar-desktop.png',style:'nextjs-portal{display:none!important}'});expect((await new AxeBuilder({page}).include('.dashboard-layout').analyze()).violations).toEqual([]);await page.getByRole('button',{name:'Create another request',exact:true}).click();await expect(page.getByRole('button',{name:'Agree and continue',exact:true})).toBeVisible();await expect(nav).toBeVisible();expect(state.writes).toHaveLength(1);
});
test('Tuitions opens the overview first and explicitly resumes an unfinished draft',async({page})=>{
 const state=await setup(page,'active'),before=structuredClone(state.getDraft());await page.goto('/dashboard/tuitions');await expect(page.getByRole('heading',{name:'Your subject enquiries',exact:true})).toBeVisible();await page.getByRole('button',{name:'Resume saved enquiry',exact:true}).click();await expect(page.getByRole('button',{name:'Agree and continue',exact:true})).toBeVisible();expect(state.getDraft()).toEqual(before);expect(state.writes).toHaveLength(0);
});
test('Tuitions stays guardian-only and other roles do not load private guardian enquiries',async({page})=>{
 await setup(page);await page.route('**/api/v1/auth/session',route=>route.fulfill({json:{account:{id:ids.teacherAccount,role:'TEACHER',name:'Synthetic teacher',verified:true},csrfToken:'synthetic-csrf'}}));const reads:string[]=[];page.on('request',request=>reads.push(new URL(request.url()).pathname));await page.goto('/dashboard/tuitions');await expect(page.getByText('Use a guardian account to create a tuition request.',{exact:true})).toBeVisible();await expect(page.getByRole('link',{name:'Tuitions',exact:true})).toHaveCount(0);expect(reads.filter(path=>/\/api\/v1\/(onboarding\/(parent|enquiry)|requests)(\/|$)/.test(path))).toEqual([]);
});
test('Hindi Tuitions menu and cards remain usable on phones',async({page})=>{
 await chooseHindi(page);await setup(page);await page.setViewportSize({width:360,height:1000});await page.goto('/dashboard/tuitions');await page.getByRole('button',{name:/ट्यूशन/}).first().click();await expect(page.locator('#dashboard-mobile-sections')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'test-results/tuitions-sidebar-hindi-phone.png',style:'nextjs-portal{display:none!important}'});
});
test('Science selection is distinct from already booked Maths and continues the correct learner, subject and teacher',async({page})=>{
 const state=await setup(page);await page.goto(url);const science=page.getByRole('article',{name:'New enquiry: Science',exact:true}),maths=page.getByRole('article',{name:'Maths enquiry',exact:true});await expect(science).toContainText('Rohan Verma');await expect(science).toContainText('Not submitted');await expect(maths).toContainText('Teacher booked for November 2026');await expect(maths.getByRole('link',{name:'View tuition arrangement'})).toHaveAttribute('href','/dashboard/arrangements?placement='+ids.placement);expect(state.writes).toHaveLength(0);await page.setViewportSize({width:390,height:1000});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect((await new AxeBuilder({page}).include('.guardian-enquiry-overview').analyze()).violations).toEqual([]);await page.locator('.guardian-enquiry-overview').screenshot({path:'test-results/subject-enquiry-overview-phone.png',style:'nextjs-portal{display:none!important}'});
 await page.setViewportSize({width:1440,height:1000});await page.locator('.guardian-enquiry-overview').screenshot({path:'test-results/subject-enquiry-overview-desktop.png',style:'nextjs-portal{display:none!important}'});await science.getByRole('button',{name:'Continue with Science',exact:true}).click();await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Agree and continue',exact:true}).click();await expect(page.getByLabel('Learner alias',{exact:true})).toHaveValue('Karina');await page.getByRole('button',{name:'Continue to tuition needs',exact:true}).click();await expect(page.getByLabel('Subject',{exact:true})).toHaveValue('Science');await page.getByRole('button',{name:'Continue to schedule',exact:true}).click();expect(state.getDraft().draft).toMatchObject({subject:'Science',preferredTeacherId:scienceTeacher,childId:ids.child});expect(state.submissions()).toBe(0);
});
test('an empty additional draft starts Science without requiring the generic create-another action',async({page})=>{
 const state=await setup(page,'empty');await page.goto(url);await page.getByRole('button',{name:'Continue with Science',exact:true}).click();await expect(page.getByRole('button',{name:'Agree and continue',exact:true})).toBeVisible();expect(state.writes).toHaveLength(0);
});
test('closed arrangements are not presented as current bookings in saved subject cards',async({page})=>{
 await setup(page,'closed');await page.goto(url);const maths=page.getByRole('article',{name:'Maths enquiry',exact:true});await expect(maths.locator('.status-badge')).toHaveText('Closed');await expect(maths).not.toContainText('Teacher booked');
});
test('assisted Science selection also stays separate from the completed Maths request',async({page})=>{
 const state=await setup(page);await page.goto('/onboarding/parent?discovery=ASSISTED&subject=Science&learner='+ids.child);const card=page.getByRole('article',{name:'New enquiry: Science',exact:true});await expect(card).toContainText('Let us search for you');await card.getByRole('button',{name:'Continue with Science',exact:true}).click();await expect(page.getByRole('button',{name:'Agree and continue',exact:true})).toBeVisible();expect(state.submissions()).toBe(0);
});
test('submitted Science shows awaiting reply beside booked Maths and revisiting does not start it again',async({page})=>{
 const state=await setup(page);await page.goto(url);await page.getByRole('button',{name:'Continue with Science',exact:true}).click();await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Agree and continue',exact:true}).click();await page.getByRole('button',{name:'Continue to tuition needs',exact:true}).click();await reviewGuardian(page);await page.getByRole('button',{name:'Submit tuition request',exact:true}).click();const science=page.getByRole('article',{name:'Science enquiry',exact:true});await expect(science).toContainText('Awaiting teacher reply');await expect(science).toContainText('Rohan Verma');await expect(page.getByRole('article',{name:'Maths enquiry',exact:true})).toContainText('Teacher booked for November 2026');expect(state.submissions()).toBe(1);const count=state.writes.length;await page.goto(url);await expect(science).toContainText('Awaiting teacher reply');await expect(page.getByRole('button',{name:'Continue with Science',exact:true})).toHaveCount(0);expect(state.writes).toHaveLength(count);expect(state.submissions()).toBe(1);
});
test('an unfinished Maths draft is preserved when a different subject is selected',async({page})=>{
 const state=await setup(page,'active');const before=structuredClone(state.getDraft());await page.goto(url);await expect(page.getByRole('heading',{name:'A saved enquiry is already in progress.',exact:true})).toBeVisible();expect(state.getDraft()).toEqual(before);expect(state.writes).toHaveLength(0);
});
test('uncertain Science restart keeps exact retry and never resubmits Maths',async({page})=>{
 const state=await setup(page,'unknown');await page.goto(url);const button=page.getByRole('button',{name:'Continue with Science',exact:true});await button.click();await expect(page.locator('main').getByRole('alert')).toContainText('couldn’t confirm');await button.click();await expect(page.getByRole('button',{name:'Agree and continue',exact:true})).toBeVisible();expect(state.writes).toHaveLength(2);expect(state.writes[1]).toEqual(state.writes[0]);expect(state.submissions()).toBe(0);
});
test('Hindi subject overview preserves authored names and subject context',async({page})=>{
 await chooseHindi(page);await setup(page);await page.setViewportSize({width:360,height:1000});await page.goto(url);await expect(page.getByRole('button',{name:/\u0915\u0947 \u0938\u093e\u0925 \u0906\u0917\u0947 \u092c\u0922\u093c\u0947\u0902/})).toBeVisible();await expect(page.getByText('Rohan Verma',{exact:true})).toBeVisible();expect((await new AxeBuilder({page}).include('.guardian-enquiry-overview').analyze()).violations).toEqual([]);
});
test('parents filter saved enquiries by child and the API is asked for that child only',async({page})=>{
 await setup(page);const ami='20000000-0000-4000-8000-0000000000a1',asked:string[]=[];
 const child=(id:string,alias:string)=>({id,guardianId:ids.guardian,alias,grade:6,board:'CBSE',schoolName:'DPS',schoolSubjects:['Maths'],educationStage:'SCHOOL',classLevel:6});
 const request=(id:string,childId:string,subject:string)=>({id,guardianId:ids.guardian,childId,subject,discoveryMethod:'MANUAL',status:'OPEN',version:1,mode:'ONLINE',language:'English',locality:'Raipur',budgetPaise:300000,schedule:'Monday 17:00',createdAt:new Date().toISOString()});
 const all=[request(mathsRequest,ids.child,'Maths'),request('40000000-0000-4000-8000-0000000000a2',ami,'Science')];
 await page.route(u=>u.pathname.endsWith('/api/v1/children'),route=>route.fulfill({json:{items:[child(ids.child,'Karina'),child(ami,'Ami')],nextCursor:null}}));
 await page.route(u=>u.pathname.endsWith('/api/v1/requests'),route=>{const id=new URL(route.request().url()).searchParams.get('childId');asked.push(id??'');return route.fulfill({json:{items:all.filter(r=>!id||r.childId===id),nextCursor:null}});});
 await page.goto('/dashboard/tuitions');const cards=page.locator('.submitted-enquiry-card');await expect(cards).toHaveCount(2);
 const filter=page.getByLabel('Show tuitions for',{exact:true});await expect(filter).toHaveValue('');
 await filter.selectOption({label:'Ami'});await expect(cards).toHaveCount(1);await expect(cards).toContainText('Science');expect(asked).toContain(ami);
 await filter.selectOption({label:'All children'});await expect(cards).toHaveCount(2);
 expect((await new AxeBuilder({page}).include('.enquiry-learner-filter').analyze()).violations).toEqual([]);
});
test('a subject the child has not saved is offered after saved ones and flagged before review',async({page})=>{
 const state=await setup(page);await page.route(u=>u.pathname.endsWith('/children/'+ids.child+'/learning-spaces'),route=>route.fulfill({json:{learner:{id:ids.child},spaces:[{subject:'Maths'}],version:1}}));
 await page.goto(url);await page.getByRole('article',{name:'New enquiry: Science',exact:true}).getByRole('button',{name:'Continue with Science',exact:true}).click();await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Agree and continue',exact:true}).click();
 await page.getByRole('button',{name:'Continue to tuition needs',exact:true}).click();const subject=page.getByLabel('Subject',{exact:true});await expect(subject).toHaveValue('Science');
 await expect(subject.locator('option').nth(1)).toHaveText('Maths');await expect(page.getByText("Science isn't in Karina's subjects yet. It will be added when you submit.",{exact:true})).toBeVisible();
 await subject.selectOption('Maths');await expect(page.getByText(/isn't in Karina's subjects yet/)).toHaveCount(0);expect(state.submissions()).toBe(0);
});
async function chooserData(page:Page,posts:any[]=[]){
 let spaces=[{subject:'Maths'},{subject:'Science'}];
 await page.route(u=>u.pathname.endsWith('/children/'+ids.child+'/learning-spaces'),route=>{if(route.request().method()==='POST'){const body=route.request().postDataJSON();posts.push(body);spaces=body.spaces;}return route.fulfill({status:route.request().method()==='POST'?201:200,json:{learner:{id:ids.child,alias:'Karina',version:3},spaces,version:posts.length+1}});});
 await page.route(u=>u.pathname.endsWith('/tuition-classes'),route=>route.fulfill({json:{items:[{kind:'PLACEMENT',id:ids.placement,state:'ONGOING',paused:false,confirmed:true,learnerName:'Karina',familyName:'Synthetic guardian',teacherName:'Ananya Sharma',subject:'Maths',mode:'ONLINE',startedOn:'2026-11-02',closedAt:null,createdAt:'2026-10-01T00:00:00Z',monthlyPaise:300000,monthsTaught:1,estimatedEarnedPaise:null}],summary:{upcoming:0,ongoing:1,completed:0,replaced:0},earnings:null}}));
}
test('Start a request shows each subject status, offers replace or another teacher, and shortlists without asking for child and subject again',async({page})=>{
 const state=await setup(page);await chooserData(page);await page.goto('/dashboard/tuitions');
 const chooser=page.locator('.request-chooser');await expect(chooser.getByRole('heading',{name:'Start a new request',exact:true})).toBeVisible();
 const maths=chooser.getByRole('radio',{name:/^Maths/});await expect(chooser.getByRole('radio',{name:'Maths Ongoing with Ananya Sharma'})).toBeVisible();
 await maths.check();await expect(chooser.getByRole('link',{name:'Replace this teacher',exact:true})).toHaveAttribute('href','/dashboard/arrangements?placement='+ids.placement);
 await expect(chooser.getByRole('button',{name:'Shortlist for me',exact:true})).toHaveCount(0);
 await chooser.getByRole('button',{name:'Add another Maths teacher',exact:true}).click();await chooser.screenshot({path:'test-results/request-chooser.png',style:'nextjs-portal{display:none!important}'});
 await page.setViewportSize({width:390,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect((await new AxeBuilder({page}).include('.request-chooser').analyze()).violations).toEqual([]);await page.setViewportSize({width:1280,height:900});
 await chooser.getByRole('button',{name:'Shortlist for me',exact:true}).click();await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Agree and continue',exact:true}).click();
 await expect(page.locator('.chosen-subject')).toContainText('Karina · Maths');expect(state.getDraft().draft).toMatchObject({childId:ids.child,subject:'Maths',discoveryMethod:'ASSISTED'});expect(state.submissions()).toBe(0);
});
test('choosing a teacher yourself for a new subject saves the subject first, then opens the filtered teacher search',async({page})=>{
 const posts:any[]=[];await setup(page);await chooserData(page,posts);await page.goto('/dashboard/tuitions');const chooser=page.locator('.request-chooser');
 await chooser.getByRole('radio',{name:/^Another subject/}).check();await chooser.getByLabel('Subject',{exact:true}).selectOption('English');
 await chooser.getByRole('button',{name:"I'll choose a teacher",exact:true}).click();await expect(page).toHaveURL(/\/teachers\?learner=.*&subject=English$/);
 expect(posts).toEqual([{expectedVersion:1,educationVersion:3,confirmed:true,spaces:[{subject:'Maths'},{subject:'Science'},{subject:'English'}]}]);
});
