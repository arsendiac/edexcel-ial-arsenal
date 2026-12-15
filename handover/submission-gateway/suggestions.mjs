/* Account-free drafts. The registry bot is authoritative for factual and registry checks. */
const schemas = Object.freeze({
  resource: ['subject','points','url','title','type','creator','time','why','checks','credit','name'],
  'mcq-explanation': ['paper','part','idea','right','wrong_A','wrong_B','wrong_C','wrong_D','checks','credit','name'],
  recall: ['resource','questions','checks','credit','name'],
  feedback: ['kind','details','page']
});
export const suggestionKinds = Object.freeze(Object.keys(schemas));
const controls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
const safeText = s => {
  // Do not let a supplied field hide subsequent issue-form headings from a reviewer.
  if (/<!--|-->|```|~~~|<\s*\/?\s*(?:details|summary|script|style|pre|table|div|iframe)\b/i.test(s)) throw Error('Use plain text in the contribution.');
  return s.replace(/@/g,'@\u200b');
};
function assertFields(input, allowed) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => !allowed.includes(k))) throw Error('Unexpected submission fields.');
}
function clean(value, key, max, min=0) {
  if (value === undefined) value = '';
  if (typeof value !== 'string' || controls.test(value)) throw Error('Check '+key+'.');
  const s = value.replace(/\s+/gu,' ').trim();
  if (s.length<min || s.length>max || s === '_No response_') throw Error('Check '+key+'.');
  return s;
}
function choice(value, options, key) {
  if (!options.includes(value)) throw Error('Choose '+key+'.');
  return value;
}
function link(s, key) {
  // Links are never fetched by this Worker. Reject whitespace, credentials and Markdown delimiters.
  if (!/^https?:\/\/[a-z0-9][a-z0-9.-]*(?::[0-9]{1,5})?(?:[/?#][^\s<>"'\\]*)?$/i.test(s)) throw Error('Enter a valid '+key+'.');
  return s;
}
function creditFields(input) {
  const credit = choice(clean(input.credit,'credit',40,1),["Don't credit me","The name below"],'a credit option');
  const raw = clean(input.name,'name',40);
  const name = raw.replace(/[<>\[\]()*_#|\\]/g,'').trim();
  if (credit === 'The name below' ? !name : !!raw) throw Error('Check the credit name.');
  return [['Credit',credit],['Name to show',safeText(name)]];
}
function context(input) {
  const paper=clean(input.paper,'paper',32,1).toUpperCase(), part=clean(input.part,'part',40,1).toLowerCase();
  if (!/^W[A-Z]{2}\d{2}_\d{4}_\d{2}(?:_[A-Z])?$/.test(paper)) throw Error('Invalid paper code.');
  if (!/^[1-9]\d{0,2}(?:\([a-z]{1,6}\))*$/.test(part)) throw Error('Invalid question or part.');
  return {paper,part};
}
function questions(raw) {
  if (!Array.isArray(raw) || raw.length<1 || raw.length>10) throw Error('Add one to ten questions.');
  const seen = new Set();
  return raw.map(item=>{
    assertFields(item,['kind','q','answer','options','correct','why']);
    const q=clean(item.q,'question',300,8), why=clean(item.why,'explanation',400);
    const answer=clean(item.answer,'answer',400);
    if (seen.has(q.toLowerCase())) throw Error('Duplicate question.');
    seen.add(q.toLowerCase());
    const lines=['Q: '+safeText(q)];
    if (item.kind==='card') {
      if (!answer || (item.options!==undefined && (!Array.isArray(item.options)||item.options.some(v=>v!==''))) ||
          (item.correct!==undefined && item.correct!==-1)) throw Error('Check the flashcard answer.');
      lines.push('A: '+safeText(answer));
    } else if (item.kind==='mcq') {
      if (answer || !Array.isArray(item.options) || item.options.length!==5 ||
          !Number.isInteger(item.correct) || item.correct<0 || item.correct>=5) throw Error('Check the multiple-choice options.');
      const opts=item.options.map(v=>clean(v,'option',150));
      const active=opts.filter(Boolean);
      if (active.length<2 || !opts[item.correct] || new Set(active.map(v=>v.toLowerCase())).size!==active.length) throw Error('Check the multiple-choice options.');
      opts.forEach((v,i)=>{if(v)lines.push((i===item.correct?'* ':'- ')+safeText(v));});
    } else throw Error('Choose a question type.');
    if (why) lines.push('Why: '+safeText(why));
    return lines.join('\n');
  }).join('\n\n');
}
export function validateSuggestion(kind,input) {
  if (!Object.hasOwn(schemas,kind)) throw Error('Unknown contribution type.');
  assertFields(input,schemas[kind]);
  const get=(key,max,min=0)=>clean(input[key],key,max,min);
  let title, fields, labels;
  if (kind==='feedback') {
    const type=choice(get('kind',40,1),["Something's broken","An idea","Something else"],'a feedback type');
    const details=get('details',3000,1), page=get('page',500);
    if(page)link(page,'page URL');
    title='Feedback: '+type;
    fields=[['What kind?',type],['Tell us more',safeText(details)],['Page',page]];
    labels=['feedback'];
  } else {
    if (input.checks!=='yes') throw Error('Confirm the required check.');
    const credit=creditFields(input);
    if (kind==='resource') {
      const subject=choice(get('subject',20,1),['Physics','Chemistry','Biology','Maths'],'a subject');
      const points=get('points',300,1), url=link(get('url',500,1),'resource URL'), label=get('title',120,1);
      const type=choice(get('type',40,1),['Video','Lecture or playlist','Notes or revision sheet','Worked examples','Interactive or simulation','Something else'],'a resource type');
      const creator=get('creator',80,1), time=get('time',8), why=get('why',600,10);
      if(time&&!/^(?:\d{1,2}:)?\d{1,2}:\d{2}$/.test(time)) throw Error('Use a time like 2:15.');
      title='Resource: '+safeText(label);
      fields=[['Subject',subject],['Spec points',safeText(points)],['Link',url],['Title',safeText(label)],['Type',type],['Made by',safeText(creator)],['Start at',time],["Why it's good",safeText(why)],['Checks',"- [x] This links to the original, made and shared by its creator (not a re-upload of someone else's work)."]];
    } else if (kind==='mcq-explanation') {
      const {paper,part}=context(input), idea=get('idea',300), right=get('right',700,20);
      const wrong=['A','B','C','D'].map(L=>[L,get('wrong_'+L,500)]);
      const count=wrong.filter(([,v])=>v).length;
      if(count<1||count>3)throw Error('Explain at least one wrong option and leave the correct option empty.');
      title='MCQ explanation: '+paper+' '+part;
      fields=[['Paper',paper],['Question or part',part],['The key idea',safeText(idea)],['Why the answer is right',safeText(right)],...wrong.map(([L,v])=>['Why '+L+' is wrong',safeText(v)]),['Checks','- [x] I wrote this myself and checked it against the mark scheme.']];
    } else {
      const resource=get('resource',500,1);
      if(!/^r\d+$/i.test(resource))link(resource,'resource URL');
      title='Recall: '+safeText(resource.slice(0,120));
      fields=[['Resource',resource],['Questions',questions(input.questions)],['Checks','- [x] I wrote these myself and checked every answer against the resource and the spec.']];
    }
    fields.push(...credit);
    labels=['contribution',kind];
  }
  // Only the gateway creates headings. Recall lines are generated from typed fields, not arbitrary Markdown.
  return {title,body:fields.map(([k,v])=>'### '+k+'\n\n'+(v||'_No response_')).join('\n\n')+'\n',labels};
}
