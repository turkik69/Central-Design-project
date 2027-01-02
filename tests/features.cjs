const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const path=require('node:path');
const {parse}=require('acorn');
const {chromium}=require('playwright');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=html.split('<script type="module">')[1].split('</script>')[0];
const ast=parse(script,{ecmaVersion:'latest',sourceType:'module'});
const names=['presentationRuntime','projectPresentationHTML','projectPosterHTML','canSelectDeptEngineers','mergeDeptEngineers','canEditDept','canEvaluate','deptCard','projectHasMe','projectAssignmentsHTML','reportEsc','sectionEngineerUsernames','saveProject','normalizeProjectTypeValue','canonicalProjectType','projectTypeLabel','renumberReportSlides','reportSequentialNumber','reportPeriodNoun','reportProjectWording'];
const funcs=ast.body.filter(n=>n.type==='FunctionDeclaration'&&names.includes(n.id.name)).map(n=>script.slice(n.start,n.end)).join('\n');
const ctx={console,Date,LOGO_DARK:'',RATE_FIELDS:[],ratingAvg:()=>0,canViewEval:()=>false,dmy:x=>x,deliveryBadge:()=>'',HEAD_TITLES:{architectural:'رئيس القسم المعماري',structural:'رئيس القسم الإنشائي',services:'رئيس قسم تصميم الخدمات'},DEPT_AR:{architectural:'المعماري',structural:'الإنشائي',services:'الخدمات'},DEPT_MAP:[['architectural'],['structural'],['services']],state:{appUser:{username:'head',jobTitle:'رئيس القسم المعماري'},users:[{username:'other',name:'مهندس إنشائي',jobTitle:'مهندس إنشائي',dept:'structural',role:'engineer'}]}};
ctx.assignableStaff=(dept)=>ctx.state.users.filter(u=>dept==='all'||u.dept===dept);
vm.createContext(ctx);
vm.runInContext(script.slice(script.indexOf('const PROJECT_TYPES='),script.indexOf('/* القوائم الأساسية الثابتة */')).replace('const PROJECT_TYPES=','globalThis.PROJECT_TYPES='),ctx);
vm.runInContext(funcs,ctx);
async function main(){
  const original={engineers:[{username:'old',name:'السابق'}],engineer:'السابق',engineerUsername:'old',status:'مكتمل',startDate:'2026-10-01',endDate:'2026-10-02',actualDate:'2026-10-02',notes:'محفوظ',eval:{quality:5},endDateApproval:'pending',unknown:{keep:true}};
  const selection={engineers:[{username:'other',name:'مهندس إنشائي'}],engineer:'مهندس إنشائي',engineerUsername:'other'};
  for(const title of Object.values(ctx.HEAD_TITLES)){
    ctx.state.appUser={username:'head',jobTitle:title,dept:Object.keys(ctx.HEAD_TITLES).find(k=>ctx.HEAD_TITLES[k]===title)};
    for(const key of Object.keys(ctx.HEAD_TITLES)){
      assert.equal(ctx.canSelectDeptEngineers(key),true);
      const merged=ctx.mergeDeptEngineers(original,key,selection);
      assert.equal(merged.engineerUsername,'other');
      for(const field of ['status','startDate','endDate','actualDate','notes','eval','endDateApproval','unknown'])assert.deepEqual(merged[field],original[field]);
      if(key!==ctx.state.appUser.dept){assert.equal(ctx.canEditDept(key),false);assert.equal(ctx.canEvaluate(key),false);}
    }
  }
  for(const jobTitle of ['المدير العام','مدير عام مساعد','تنسيق ومتابعة','مهندس معماري']){
    ctx.state.appUser={username:'ordinary',jobTitle,dept:jobTitle==='مهندس معماري'?'architectural':''};
    assert.equal(ctx.canSelectDeptEngineers('structural'),false);
    assert.equal(JSON.stringify(ctx.mergeDeptEngineers(original,'structural',selection)),JSON.stringify(original));
  }
  ctx.state.appUser={username:'head',jobTitle:'رئيس القسم المعماري',dept:'architectural'};
  assert.equal(JSON.stringify(ctx.mergeDeptEngineers(original,'structural',null)),JSON.stringify(original));
  // Exercise the actual nested form serializers, then the actual save routine.
  const find=(node,id)=>{
    if(node&&node.type==='VariableDeclarator'&&node.id.name===id)return node.init;
    if(node&&typeof node==='object')for(const value of Object.values(node)){
      if(Array.isArray(value)){for(const child of value){const found=find(child,id);if(found)return found;}}
      else if(value&&typeof value==='object'){const found=find(value,id);if(found)return found;}
    }
  };
  ctx.data={structural:original};ctx.selection=selection;
  const serializer=find(ast,'sectionData');
  vm.runInContext('globalThis.serialized=('+script.slice(serializer.start,serializer.end)+")('str','structural',selection)",ctx);
  assert.equal(ctx.serialized.engineerUsername,'other');
  for(const field of ['status','startDate','endDate','actualDate','notes','eval','endDateApproval','unknown'])assert.deepEqual(ctx.serialized[field],original[field]);
  let persisted;
  Object.assign(ctx,{logActivity:()=>{},detectCompletions:()=>{},fireEndDateNotifs:()=>{},db:{},APP_ID:'test',FB:{doc:()=>({}),updateDoc:async(ref,payload)=>{persisted=payload;}}});
  await ctx.saveProject({structural:ctx.serialized},'project',{structural:original});
  assert.equal(persisted.structural.engineerUsername,'other');
  for(const field of ['status','actualDate','eval','endDateApproval','unknown'])assert.deepEqual(persisted.structural[field],original[field]);
  // Eight approved project types: فكرة مبدئية is its own type, separate from أفكار ومقترحات.
  assert.deepEqual([...ctx.PROJECT_TYPES],['حدائق ومتنزهات','مماشي','مباني ومرافق','فكرة مبدئية','أفكار ومقترحات','معارض','مبادرات','أخرى']);
  assert.equal(ctx.canonicalProjectType({type:'فكرة مبدئية',overallStatus:'قيد التصميم'}),'فكرة مبدئية');
  assert.equal(ctx.canonicalProjectType({type:'الأفكار المبدئية'}),'فكرة مبدئية');
  assert.equal(ctx.canonicalProjectType({type:'أفكار ومقترحات',overallStatus:'فكرة مبدئية'}),'أفكار ومقترحات','existing stored type not moved');
  assert.equal(ctx.canonicalProjectType({type:'حديقة'}),'حدائق ومتنزهات');
  assert.equal(ctx.canonicalProjectType({type:'ممشى'}),'مماشي');
  assert.equal(ctx.canonicalProjectType({type:'مبنى'}),'مباني ومرافق');
  assert.equal(ctx.canonicalProjectType({type:'أخرى',customType:'مقترحات'}),'أفكار ومقترحات');
  assert.equal(ctx.canonicalProjectType({type:'أخرى',customType:'أفكار'}),'أفكار ومقترحات');
  assert.equal(ctx.canonicalProjectType({type:'معارض'}),'معارض');
  // Explicit saved type wins over name/status inference (المعارض in the name must not override مماشي).
  assert.equal(ctx.canonicalProjectType({name:'تصميم أولي لمشروع تشجير شارع الوزارات -المعارض',type:'مماشي',overallStatus:'مكتمل'}),'مماشي');
  assert.equal(ctx.projectTypeLabel({name:'تصميم أولي لمشروع تشجير شارع الوزارات -المعارض',type:'مماشي'}),'مماشي');
  assert.equal(ctx.canonicalProjectType({name:'مبادرة معرض الأفكار',type:'حدائق ومتنزهات',overallStatus:'فكرة مبدئية'}),'حدائق ومتنزهات');
  assert.equal(ctx.canonicalProjectType({name:'مشروع المعارض',type:'ممشى'}),'مماشي');
  // Name inference remains only for legacy records with no saved type.
  assert.equal(ctx.canonicalProjectType({name:'مشروع المعارض'}),'معارض');
  assert.equal(ctx.canonicalProjectType({type:'أخرى',customType:'تصنيف خاص'}),'أخرى');
  // «أخرى» is not a real classification: correct it from the project's true nature in its name.
  assert.equal(ctx.canonicalProjectType({name:'ركن معرض كوميكس',type:'أخرى'}),'معارض');
  assert.equal(ctx.canonicalProjectType({name:'أركان معارض',type:'أخرى'}),'معارض');
  assert.equal(ctx.canonicalProjectType({name:'ركن معرض بيت البناء',type:'أخرى'}),'معارض');
  assert.equal(ctx.canonicalProjectType({name:'حديقة قريات -محيا',type:'أخرى'}),'حدائق ومتنزهات');
  assert.equal(ctx.canonicalProjectType({name:'ممشى خور القرم',type:'أخرى'}),'مماشي');
  assert.equal(ctx.canonicalProjectType({name:'مبنى مركز الخدمات',type:'أخرى'}),'مباني ومرافق');
  assert.equal(ctx.canonicalProjectType({name:'مبادرة تشجير الأحياء',type:'أخرى'}),'مبادرات');
  assert.equal(ctx.canonicalProjectType({name:'مقترح حديقة هبطه العيد',type:'أخرى'}),'حدائق ومتنزهات');
  assert.equal(ctx.canonicalProjectType({name:'فكرة مبدئية',type:'أخرى'}),'أفكار ومقترحات');
  // Legacy records with no saved type get their true classification from the name too.
  assert.equal(ctx.canonicalProjectType({name:'حديقة عامة بالحاجر'}),'حدائق ومتنزهات');
  assert.equal(ctx.canonicalProjectType({name:'مسار مشاة الوادي'}),'مماشي');
  // A real saved type still wins over the name, even against a garden/exhibition word.
  assert.equal(ctx.canonicalProjectType({name:'حديقة المعارض',type:'مماشي'}),'مماشي');
  assert.equal(ctx.projectTypeLabel({type:'أخرى',customType:'تصنيف خاص'}),'أخرى — تصنيف خاص');
  for(const marker of ["['gardens','حدائق ومتنزهات']","['walkways','مماشي']","['buildings','مباني ومرافق']","['ideasProposals','أفكار ومقترحات']","['exhibitions','معارض']","['initiatives','مبادرات']","['other','أخرى']",'exhibitions:'])assert(html.includes(marker),marker);
  assert(!html.includes("['opinions','الآراء الفنية']"));
  // Requesting entities: original list plus only the IT directorate.
  assert(html.includes("entity:['مسقط','مطرح','بوشر','السيب','العامرات','قريات',\n    'المديرية العامة للشؤون الصحية','المديرية العامة للتخطيط والاستثمار',\n    'المديرية العامة للمشاريع والتشجير','المديرية العامة لتقنية المعلومات',\n    'جهة أخرى…','مكتب الرئيس']"));
  for(const removed of ['المديرية العامة للشؤون الفنية','المديرية العامة للمشاريع','المديرية العامة للتشجير والمتنزهات','المديرية العامة للاستثمار والتطوير الاقتصادي','المديرية العامة لتطوير الخدمات','المديرية العامة لمسح الكميات والعقود','المديرية العامة للشؤون الإدارية والمالية','المديرية العامة للشؤون المالية','المديرية العامة للموارد البشرية','المديرية العامة للنقليات','المديرية العامة لبلدية مسقط بمطرح الكبرى','المديرية العامة لبلدية مسقط ببوشر','المديرية العامة لبلدية مسقط بالسيب','المديرية العامة لبلدية مسقط بالعامرات','المديرية العامة لبلدية مسقط بقريات'])assert(!html.includes(`'${removed}'`),removed);
  // Periodic reports: detailed/summary choice wired to preview, slides and Excel.
  for(const marker of ['data-rep-display="detailed"','data-rep-display="summary"','displayMode:selDisplayMode','function reportDisplayMode(options)','reportProjectPortfolio(d,options)','rep-group-chip','REPORT_GROUP_ICONS','rep-choice-grid'])assert(html.includes(marker),marker);
  assert(html.includes("reportDisplayMode(options)==='detailed'"));
  // Summary generalizes to every status: names-only lists, no detail cards for active projects.
  assert(html.includes('reportStatusNameGroups(group.projects)'));
  assert(html.includes('reportStatusNameGroups(g.projects)'));
  assert(!html.includes("reportProjectCards(active,d)"));
  assert(html.includes("كل المشاريع — مكتملة وقيد العمل — بأسمائها مجمعة"));
  // Filled slides: consecutive categories/sections share a slide instead of near-empty pages.
  assert(html.includes('beautiful-project-cards-20270101'));
  assert(!html.includes("'المشاريع · '+group.title"),'projects word not repeated per category');
  assert(html.includes('rows-with-indicators-20270101')&&html.includes('نسبة ${reportEsc(group.title)} من مشاريع الفترة')&&html.includes('reportCategoryHead'),'rows with indicators: counter circle + percentage bar');
  {
    const packCtx={console,reportEsc:x=>String(x),reportGroupIcon:()=>'',
      reportProjectCards:projects=>projects.map(p=>'<article>'+p.name+'</article>').join(''),
      reportCategoryHead:(group,statusLabel,total,grandTotal,suffix)=>'<h3>'+group.title+' '+statusLabel+(suffix?' '+suffix:'')+'</h3>',
      reportNameList:(group,columns,total,statusLabel,suffix)=>'<section>'+group.title+' '+statusLabel+(suffix?' '+suffix:'')+':'+group.projects.map(p=>p.name).join(',')+'</section>'};
    vm.createContext(packCtx);
    vm.runInContext('globalThis.REPORT_SLIDE_CAPACITY=588;',packCtx);
    vm.runInContext(ast.body.filter(n=>n.type==='FunctionDeclaration'&&['createReportSlidePacker','reportCardHeight','packDetailedProjectGroups','reportNameHeight','packSummaryNameSections'].includes(n.id.name)).map(n=>script.slice(n.start,n.end)).join('\n'),packCtx);
    const mk=(title,n)=>({title,key:title,tone:'active',icon:'',projects:Array.from({length:n},(_,i)=>({name:title+' مشروع '+(i+1)}))});
    let packer=packCtx.createReportSlidePacker();
    packCtx.packDetailedProjectGroups(packer,[mk('حدائق ومتنزهات',2),mk('مماشي',2)],{});
    let packed=packer.finish();
    assert.equal(packed.length,1,'two small detailed categories share one slide');
    assert(packed[0][1].includes('حدائق ومتنزهات')&&packed[0][1].includes('مماشي'));
    packer=packCtx.createReportSlidePacker();
    packCtx.packDetailedProjectGroups(packer,[mk('حدائق ومتنزهات',9),mk('مماشي',2)],{});
    packed=packer.finish();
    assert.equal(packed.length,2,'detailed remainder fills with next category');
    assert(!packed[1][1].includes('تابع')&&packed[1][1].includes('مماشي'),'continued section has no continued label');
    packer=packCtx.createReportSlidePacker();
    packCtx.packSummaryNameSections(packer,[{group:mk('حدائق ومتنزهات',0),statusLabel:'مكتملة',items:mk('حديقة',2).projects},{group:mk('مماشي',0),statusLabel:'مكتملة',items:mk('ممشى',2).projects}]);
    packed=packer.finish();
    assert.equal(packed.length,1,'two small summary categories share one slide');
    packer=packCtx.createReportSlidePacker();
    packCtx.packSummaryNameSections(packer,[{group:mk('حدائق ومتنزهات',0),statusLabel:'مكتملة',items:mk('حديقة',30).projects}]);
    {const summaryPacked=packer.finish();assert(summaryPacked.length<=3,'summary rows fill slides without crowding');assert(!summaryPacked.map(x=>x[1]).join('').includes('تابع'),'summary continued sections have no continued label');}
    // Balanced density: 32 completed gardens fill a slide comfortably (roomier rows), next section follows full.
    packer=packCtx.createReportSlidePacker();
    const gardens=Array.from({length:32},(_,i)=>({name:'تصميم حديقة عامة رقم '+(i+1)+' بالحي السكني'}));
    packCtx.packSummaryNameSections(packer,[{group:mk('حدائق ومتنزهات',0),statusLabel:'مكتملة',items:gardens},{group:mk('مماشي',0),statusLabel:'قيد العمل',items:mk('ممشى',6).projects}]);
    packed=packer.finish();
    assert(packed.length<=3,'32 gardens + next section: full roomy slides, no half-empty pages');
    assert(packed.map(x=>x[1]).join('').includes('مماشي'));
    assert.equal(packed[0][0],'المشاريع','projects word once at slide head');
  }
  // Status display choice (الكل / قيد العمل / مكتمل) in reports + KPI, persisted, wired to data/exports.
  for(const marker of ['id="repStatusFilter"','id="kpiStatusFilter"','الحالة المراد عرضها','centralReportStatusFilter','statusFilter:selStatusFilter','function applyReportStatusFilter(data,filter)','function projectMatchesReportStatus(project,filter)','setReportStatusFilter(sf.value)','selStatusFilter=setReportStatusFilter(e.target.value)'])assert(html.includes(marker),marker);
  assert(!html.includes('id="repDescription"'));
  // Editable PPTX: textless background image + visible real text elements (never transparent overlay).
  for(const marker of ['captureSlideImage(page,true)','كل نص في هذه الشريحة عنصر نصي حقيقي','lineSpacingMultiple:item.lineMultiple'])assert(html.includes(marker),marker);
  assert(!html.includes('transparency:100'));
  // Period lists: current year/period appears once even with many same-year and malformed dates.
  {
    const periodCtx={console,Date,state:{projects:[{startDate:'2027-01-01',endDate:'2027-12-31',architectural:{status:'قيد العمل',startDate:'2027-06-01',endDate:'2026-05-01'},structural:{status:'لا يوجد'},services:{status:'لا يوجد'},ideaStages:[{date:'2027-03-01'}],opinionStages:[{date:'2025-02-01'}]}],meetings:[{date:'2027-01-15'}],visits:[{date:'2024-04-01'}],myworks:[{type:'log',date:'2027-02-01'},{type:'log',date:'2027/02/01'},{type:'log',date:'غير مؤرخ'}]},DEPT_MAP:[['architectural'],['structural'],['services']],isCoordinationWork:()=>true,opinionAllRecords:()=>[{date:'2027-01-01'},{date:'2027-11-01'},{date:'2026-01-01'}]};
    vm.createContext(periodCtx);
    const periodNames=['ym','reportToday','reportPeriodKey','uniquePeriodKeys','reportPeriodOptions','opinionPeriodOptions','yearOptionsList','yearOptionsHTML'];
    vm.runInContext(ast.body.filter(n=>n.type==='FunctionDeclaration'&&periodNames.includes(n.id.name)).map(n=>script.slice(n.start,n.end)).join('\n'),periodCtx);
    const years=periodCtx.reportPeriodOptions('year');
    assert.equal(years.filter(y=>y===String(new Date().getFullYear())).length,1,years.join(','));
    assert.equal(new Set(years).size,years.length);
    for(const kind of ['month','quarter','half','year']){
      const keys=periodCtx.reportPeriodOptions(kind);
      assert.equal(new Set(keys).size,keys.length,kind+':'+keys.join(','));
      const opinion=periodCtx.opinionPeriodOptions(kind);
      assert.equal(new Set(opinion).size,opinion.length,'opinion '+kind);
    }
    const yearList=periodCtx.yearOptionsList(new Date().getFullYear());
    assert.equal(yearList.filter(y=>y===new Date().getFullYear()).length,1,yearList.join(','));
    assert.equal(new Set(yearList).size,yearList.length);
    assert.equal((periodCtx.yearOptionsHTML(2027,true).match(/عام 2027/g)||[]).length,1);
    assert(html.includes('period-dedupe-20270101'));
  }
  // Organized KPI page and canonical 16:9 exports with embedded building background.
  for(const marker of ['kpi-control-panel','kpi-choice-grid','kpiOrganizedStyles','width:1280px;height:720px','const format=[320,180]','@page{size:320mm 180mm;margin:0}','@page Section1{size:13.333in 7.5in landscape;margin:0','prepareExportPage','setExcelPrintSetup','slide-content','captureSlideImage','writeExcelFile','downloadDocxSlides'])assert(html.includes(marker),marker);
  assert(!html.includes('muscat-building-faint.svg'));assert(!html.includes('muscat-building-watermark.svg'));
  assert(html.includes('url("${BG_BUILDING}")'));assert(!html.includes("page.style.width=page.classList.contains('kpi-poster-page')?'1430px':'1120px'"));

  // One-page indicators template + vibrant consistent colors.
  for(const marker of ['صفحة مؤشرات واحدة — ملخص تنفيذي','شرائح مؤشرات تفصيلية — عرض تقديمي','جدول مؤشرات قابل للتحليل — بيانات Excel','طريقة استخراج المؤشرات','صيغة الملف','data-kpi-method','kpiExtractControlsHTML','centralKpiExtractMethod','عام محدد','العام المراد استخراج مؤشراته','نصف عام محدد','onePageHTML','onePageControlsHTML','bindOnePageControls','deckPng','REPORT_CATEGORY_TINTS','vibrantReportStyles','summary-all-statuses-20270101','function reportStatusNameGroups(projects)','function reportNameList(group','معاينة النمط','slidesPatternPreviewHTML','kpiExcelPreviewHTML','fitPatternPreviews','data-pattern-preview'])assert(html.includes(marker),marker);
  // No one-page element customization, no forced current year.
  for(const gone of ['data-op-section','data-op-count','data-op-title','data-op-note','centralOnePageSettings','العام الحالي','النصف الحالي','السنة الحالية'])assert(!html.includes(gone),gone);
  assert(html.includes('عناصر اللوحة'));
  // Reports page: same extraction-method choice (not forced one-page), synced + combined respects it.
  for(const marker of ["kpiExtractControlsHTML(effectiveKpiElements([...selectedKpis],config()),'rep'","data-kpi-method","setKpiExtractMethod(el.dataset.kpiMethod);fill()","repFmtExcel","repFmtSlides","withKpiRange(repScope()","kpiMethodShortLabel(kpiExtractMethod)","kpiExtractMethod==='onepage'?onePageHTML","report-kpi-method-20270101",'function yearOptionsList','function yearOptionsHTML','yearOptionsHTML(kpiYear,true)','yearOptionsHTML(kpiYear,false)'])assert(html.includes(marker),marker);
  assert(!html.includes("${onePageControlsHTML('rep')}"));
  {
    const projects=[
      {name:'حديقة مكتملة تجريبية',type:'حدائق ومتنزهات',requestingEntity:'بوشر',overallStatus:'مكتمل'},
      {name:'ممشى قيد العمل تجريبي',type:'مماشي',requestingEntity:'السيب',overallStatus:'قيد العمل'},
      {name:'معرض قيد العمل تجريبي',type:'معارض',requestingEntity:'بوشر',overallStatus:'قيد العمل'},
      {name:'فكرة مبدئية تجريبية',type:'أفكار ومقترحات',requestingEntity:'بوشر',overallStatus:'فكرة مبدئية'},
      {name:'رأي فني تجريبي',type:'حدائق ومتنزهات',requestingEntity:'بوشر',overallStatus:'رأي فني'}];
    const dataFor=(kind,key)=>({kind,key,label:key==='2026'?'عام 2026':'عام 2027',from:key+'-01-01',to:key+'-12-31',statusFilter:'all',
      projects:key==='2026'?projects.slice(0,1):projects,meetings:[{}],visits:[{},{}],
      byDept:[{label:'القسم المعماري',done:2,planned:1},{label:'القسم الإنشائي',done:1,planned:1},{label:'قسم تصميم الخدمات',done:3,planned:0}],
      administrative:{total:5,done:3,wip:2},challenges:{open:2,byImpact:{'مرتفع':1}}});
    const opCtx={console,Date,localStorage:{_:{},getItem(k){return this._[k]||null;},setItem(k,v){this._[k]=v;}},
      PROJECT_TYPES:['حدائق ومتنزهات','مماشي','مباني ومرافق','أفكار ومقترحات','معارض','مبادرات','أخرى'],
      REPORT_PROJECT_GROUPS:[['gardens'],['walkways'],['buildings'],['preliminaryIdeas'],['ideasProposals'],['exhibitions'],['initiatives'],['other']],REPORT_ORGANIZATION:'بلدية مسقط - دائرة التصميم المركزي',BG_BUILDING:'',
      reportEsc:x=>String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;'),
      normalizeReportStatusFilter:v=>['active','completed'].includes(v)?v:'all',
      reportStatusFilterLabel:v=>({all:'الكل',active:'قيد العمل',completed:'مكتمل'})[v]||'الكل',
      reportIncludesPreliminaryIdeas:opts=>!opts||!Object.prototype.hasOwnProperty.call(opts,'includePreliminaryIdeas')||opts.includePreliminaryIdeas===undefined?true:!!opts.includePreliminaryIdeas,
      reportIncludesIdeasProposals:opts=>!opts||!Object.prototype.hasOwnProperty.call(opts,'includeIdeasProposals')||opts.includeIdeasProposals===undefined?true:!!opts.includeIdeasProposals,
      isPreliminaryIdeaProject:p=>p.overallStatus==='فكرة مبدئية',isIdeasProposalsProject:p=>p.overallStatus!=='فكرة مبدئية'&&p.type==='أفكار ومقترحات',
      reportProjectTypeName:p=>p.overallStatus==='رأي فني'?'الآراء الفنية':p.overallStatus==='فكرة مبدئية'?'الأفكار المبدئية':p.type,
      reportScopedData:(kind,key,opts)=>{const d=dataFor(kind,key);const groupOf=p=>p.overallStatus==='رأي فني'?'opinions':p.overallStatus==='فكرة مبدئية'?'preliminaryIdeas':({'حدائق ومتنزهات':'gardens','مماشي':'walkways','معارض':'exhibitions','أفكار ومقترحات':'ideasProposals'}[p.type]||'other');const projects=(!opts.sections||opts.sections.includes('projects'))?d.projects.filter(p=>(opts.includePreliminaryIdeas!==false||p.overallStatus!=='فكرة مبدئية')&&(opts.includeIdeasProposals!==false||p.type!=='أفكار ومقترحات'||p.overallStatus==='فكرة مبدئية')&&(!opts.groups||opts.groups.includes(groupOf(p)))):[];const opinionsProjects=projects.filter(p=>p.overallStatus==='رأي فني');const visibleProjects=['report','both'].includes(opts.opinionsPlacement)?projects:projects.filter(p=>p.overallStatus!=='رأي فني');return {...d,projects:visibleProjects,opinionsProjects,opinionsPlacement:opts.opinionsPlacement||'kpi',meetings:(!opts.sections||opts.sections.includes('meetings'))?d.meetings:[],visits:(!opts.sections||opts.sections.includes('visits'))?d.visits:[],administrative:(!opts.sections||opts.sections.includes('administrative'))?d.administrative:{total:0,done:0,wip:0},statusFilter:opts.statusFilter};},
      reportProjectMetrics:d=>({total:d.projects.length,completed:d.projects.filter(p=>p.overallStatus==='مكتمل').length,active:d.projects.filter(p=>p.overallStatus!=='مكتمل').length,stopped:0}),
      reportPeriodSpec:(kind,key)=>({label:key==='2026'?'عام 2026':'عام 2027'}),
      canonicalProjectType:p=>p.type,isTechnicalOpinionProject:p=>p.overallStatus==='رأي فني',isEffectivelyDone:p=>p.overallStatus==='مكتمل',projectIsStopped:()=>false,
      reportBriefText:(v,n)=>String(v).slice(0,n),reportBrandLogo:()=>'',reportToday:()=>'2027-01-01'};
    vm.createContext(opCtx);
    opCtx.opinionsPlacement='kpi';opCtx.preliminaryIdeasPlacement='both';const opNames=['reportPeriodNoun','reportProjectWording','vibrantReportStyles','onePageSettings','saveOnePageSettings','previousPeriodKey','onePageMetrics','onePageDelta','onePageBars','onePageHTML','onePageStyles','normalizeOpinionsPlacement','opinionsPlacementFromOptions','opinionsInReport','opinionsInKpi','normalizePreliminaryIdeasPlacement','preliminaryIdeasPlacementFromOptions','preliminaryIdeasInReport','preliminaryIdeasInKpi','kpiActivityCounters','kpiCountersHTML'];
    const opConsts=script.slice(script.indexOf('const REPORT_CATEGORY_COLORS='),script.indexOf('function vibrantReportStyles'));
    vm.runInContext(opConsts.replace('const REPORT_CATEGORY_COLORS=','globalThis.REPORT_CATEGORY_COLORS=').replace('const REPORT_STATUS_COLORS=','globalThis.REPORT_STATUS_COLORS='),opCtx);
    vm.runInContext("globalThis.ONE_PAGE_SECTIONS=[['cards'],['types'],['entities'],['highlights'],['departments'],['bottom']];",opCtx);
    vm.runInContext(ast.body.filter(n=>n.type==='FunctionDeclaration'&&opNames.includes(n.id.name)).map(n=>script.slice(n.start,n.end)).join('\n'),opCtx);
    assert.equal(opCtx.previousPeriodKey('year','2027'),'2026');
    assert.equal(opCtx.previousPeriodKey('quarter','2027-Q1'),'2026-Q4');
    assert.equal(opCtx.previousPeriodKey('month','2027-01'),'2026-12');
    const page=opCtx.onePageHTML('year','2027','all',null);
    for(const marker of ['one-page-slide','صفحة مؤشرات التصميم المركزي — عام 2027','مشاريع خلال العام','نسبة الإنجاز','توزيع التصنيفات','حسب الجهة الطالبة','أبرز المشاريع','أداء الأقسام','الأعمال الإدارية','#15965c'])assert(page.includes(marker),marker);
    // Fixed template: settings always show every section.
    const fixed=opCtx.onePageSettings();
    assert(Object.values(fixed.sections).every(Boolean)&&fixed.highlightCount===5&&!fixed.title&&!fixed.note);
    assert(!page.includes('تحديات'),'one-page KPI must not show challenges');
    for(const marker of ['op-counters','<b>5</b><span>الأعمال الإدارية</span>','<b>2</b><span>الزيارات</span>','<b>1</b><span>الاجتماعات</span>','<b>1</b><span>الآراء الفنية</span>'])assert(page.includes(marker),'one-page activity counter '+marker);
    assert(!page.includes('رأي فني تجريبي'),'opinions in KPI as number only, no name');
    assert(page.includes('الأفكار المبدئية')&&page.includes('أفكار ومقترحات')&&page.includes('فكرة مبدئية تجريبية'),'one-page separates preliminary ideas and proposals rows');
    const pageNoIdeas=opCtx.onePageHTML('year','2027','all',{...opCtx.onePageSettings(),includePreliminaryIdeas:false});
    assert(!pageNoIdeas.includes('الأفكار المبدئية')&&!pageNoIdeas.includes('فكرة مبدئية تجريبية')&&pageNoIdeas.includes('أفكار ومقترحات'),'preliminary toggle off keeps proposals row separate');
    const pageNoProposals=opCtx.onePageHTML('year','2027','all',{...opCtx.onePageSettings(),includeIdeasProposals:false});
    assert(pageNoProposals.includes('الأفكار المبدئية')&&pageNoProposals.includes('فكرة مبدئية تجريبية')&&!pageNoProposals.includes('أفكار ومقترحات'),'proposals toggle off keeps preliminary row separate');
    const pageUnchecked=opCtx.onePageHTML('year','2027','all',{...opCtx.onePageSettings(),reportOptions:{sections:['projects'],groups:['gardens']},kpiElements:['2','4']});
    assert(!pageUnchecked.includes('الأعمال الإدارية')&&!pageUnchecked.includes('أداء الأقسام')&&!pageUnchecked.includes('نسبة الإنجاز'),'one-page hides unchecked section/elements');
    assert(pageUnchecked.includes('توزيع التصنيفات')&&pageUnchecked.includes('حدائق ومتنزهات')&&!pageUnchecked.includes('مماشي')&&!pageUnchecked.includes('معارض'),'one-page types only selected categories');
    const page2026=opCtx.onePageHTML('year','2026','all',null);
    assert(page2026.includes('عام 2026')&&page2026.includes('توزيع التصنيفات'));
    assert(opCtx.onePageStyles().includes('.op-card'));
    for(const absent of ['الحالة المراد عرضها','المقارنة مع','عن الفترة السابقة','↑','↓'])assert(!page.includes(absent),'one-page must not show '+absent);
    // Instant pattern previews for every extraction method.
    opCtx.slideDeckStyles=()=>'';opCtx.kpiPosterStyles=()=>'';
    opCtx.kpiVisualModel=()=>({d:{...dataFor('year','2027'),byType:new Map([['حدائق ومتنزهات',1]]),administrative:{total:1,done:1,wip:0,items:[{date:'2027-01-01',title:'عمل تجريبي',status:'done',category:'تنسيق',by:'مهندس'}]},challenges:{open:1,total:1,byImpact:{},items:[{title:'تحدٍّ تجريبي',nature:'',category:'',impact:'مرتفع'}]}},
      trend:[{label:'يناير',done:1,planned:2}],statuses:[['مكتمل',1]],departments:[{label:'القسم المعماري',k:{total:3,done:2,wip:1,completion:67,punctuality:100}}],priorities:[]});
    opCtx.kpiScopeSectionAllowed=()=>true;opCtx.projectPriorityReasons=()=>[];opCtx.CHALLENGE_NATURE_AR={};opCtx.CHALLENGE_CATEGORY_AR={};
    vm.runInContext(ast.body.filter(n=>n.type==='FunctionDeclaration'&&['patternPreviewStyles','slidesPatternPreviewHTML','kpiExcelPreviewHTML','challengeTitleCounts'].includes(n.id.name)).map(n=>script.slice(n.start,n.end)).join('\n'),opCtx);
    const slidesPreview=opCtx.slidesPatternPreviewHTML(['<section class="lead-slide">أ</section>','<section class="lead-slide">ب</section>'],'شرائح مؤشرات تفصيلية — عرض تقديمي');
    assert(slidesPreview.includes('معاينة النمط: شرائح مؤشرات تفصيلية')&&slidesPreview.includes('شريحة 2 من 2')&&slidesPreview.includes('data-thumb-frame'));
    const excelPreview=opCtx.kpiExcelPreviewHTML(['1','2','3','4','6','7']);
    for(const marker of ['معاينة النمط: جدول مؤشرات قابل للتحليل','pattern-table','عدّادات الأنشطة','الأعمال الإدارية','الزيارات','الاجتماعات','الآراء الفنية','01 / حركة الإنجاز','القسم المعماري','06 / الأعمال الإدارية'])assert(excelPreview.includes(marker),marker);assert(!excelPreview.includes('عمل تجريبي'),'admin details must not appear in KPI');assert(!excelPreview.includes('تحدٍّ تجريبي')&&!excelPreview.includes('تحديات الدائرة'),'challenges must not appear in KPI');
  }
  {
    // Free year choice: kpiRange honours the chosen year/half, comparison follows it.
    const rangeCtx={console,Date,MONTH_NAMES:[],kpiMonth:'2027-01',kpiHalf:2,reportToday:()=>'2027-01-01'};
    vm.createContext(rangeCtx);
    vm.runInContext(ast.body.filter(n=>n.type==='FunctionDeclaration'&&['kpiRange','previousPeriodKey'].includes(n.id.name)).map(n=>script.slice(n.start,n.end)).join('\n'),rangeCtx);
    assert.equal(rangeCtx.kpiRange('year',2026).label,'عام 2026');
    assert.equal(rangeCtx.kpiRange('year',2027).label,'عام 2027');
    assert.equal(rangeCtx.kpiRange('half',2026).label,'النصف الثاني من عام 2026');
    assert.equal(rangeCtx.previousPeriodKey('year','2026'),'2025');
  }
  // Stage-duplicate dedupe: idea -> detailed counts once (advanced kept), distinct projects stay.
  {
    const ddCtx={console,Date,localStorage:{_:{},getItem(k){return this._[k]||null;},setItem(k,v){this._[k]=v;}}};
    vm.createContext(ddCtx);
    vm.runInContext(script.slice(script.indexOf('const PROJECT_TYPES='),script.indexOf('/* القوائم الأساسية الثابتة */')),ddCtx);
    const ddNames=['normalizeProjectTypeValue','canonicalProjectType','normalizeProjectNameForDedupe','projectStageRank','isIdeaStageProject','isPreliminaryIdeaProject','isTechnicalOpinionProject','technicalOpinionBadge','isAdvancedStageProject','projectDedupeDate','projectsAreStageDuplicates','dedupeStageProjects','duplicatesExcludedNote'];
    vm.runInContext(ast.body.filter(n=>n.type==='FunctionDeclaration'&&ddNames.includes(n.id.name)).map(n=>script.slice(n.start,n.end)).join('\n'),ddCtx);
    const idea={id:'1',name:'مقترح حديقة القرم المقابلة للفن زوون',type:'أفكار ومقترحات',overallStatus:'فكرة مبدئية',requestingEntity:'المديرية العامة للمشاريع والتشجير',startDate:'2026-01-01'};
    const detailed={id:'2',name:'حديقة القرم المقابلة للفن زوون',type:'حدائق ومتنزهات',overallStatus:'خرائط تفصيلية',requestingEntity:'المديرية العامة للمشاريع والتشجير',startDate:'2026-06-01'};
    const other={id:'3',name:'حديقة قريات محيا',type:'حدائق ومتنزهات',overallStatus:'خرائط تفصيلية',requestingEntity:'قريات'};
    const similar={id:'4',name:'حديقة القرم البحرية',type:'أفكار ومقترحات',overallStatus:'فكرة مبدئية',requestingEntity:'مطرح'};
    const result=ddCtx.dedupeStageProjects([idea,detailed,other,similar]);
    assert.equal(result.kept.length,3);
    assert.equal(result.excluded.length,1);
    assert.equal(result.excluded[0].id,'1');
    assert(result.kept.some(p=>p.id==='2'));
    // Exact normalized name merges regardless of stage (Turki: شارع الوزارات twice = one).
    const a={id:'5',name:'إنشاء ممشى الوادي',type:'أفكار ومقترحات',overallStatus:'فكرة مبدئية'};
    const b={id:'6',name:'انشاء ممشي الوادي',type:'مماشي',overallStatus:'قيد التصميم'};
    assert.equal(ddCtx.dedupeStageProjects([a,b]).kept.length,1);
    assert.equal(ddCtx.dedupeStageProjects([detailed,{...detailed,id:'7'}]).kept.length,1);
    const wiz1={id:'8',name:'تشجير شارع الوزارات',type:'حدائق ومتنزهات',overallStatus:'مكتمل'};
    const wiz2={id:'9',name:'تشجير شارع الوزارات',type:'حدائق ومتنزهات',overallStatus:'قيد التصميم'};
    assert.equal(ddCtx.dedupeStageProjects([wiz1,wiz2]).kept.length,1,'شارع الوزارات duplicated counts once');
    assert.equal(ddCtx.dedupeStageProjects([wiz1,{...wiz2,name:'تشجير شارع الوزارات - المرحلة الثانية'}]).kept.length,2,'distinct phase stays');
    assert.equal(ddCtx.dedupeStageProjects([{...wiz1,projectNo:'101'},{...wiz2,projectNo:'102'}]).kept.length,2,'different explicit numbers stay');
    // Split: preliminary = status فكرة مبدئية or explicit legacy label; proposals = type أفكار ومقترحات only.
    assert.equal(ddCtx.isPreliminaryIdeaProject({name:'أ',type:'حدائق ومتنزهات',overallStatus:'فكرة مبدئية'}),true);
    assert.equal(ddCtx.isPreliminaryIdeaProject({name:'ب',type:'أفكار ومقترحات',overallStatus:'قيد التصميم'}),false);
    assert.equal(ddCtx.isIdeasProposalsProject({name:'ب',type:'أفكار ومقترحات',overallStatus:'قيد التصميم'}),true);
    assert.equal(ddCtx.isIdeasProposalsProject({name:'ب2',type:'أفكار ومقترحات',overallStatus:'فكرة مبدئية'}),false);
    assert.equal(ddCtx.isIdeasProposalsProject({name:'ب3',type:'حدائق ومتنزهات',overallStatus:'فكرة مبدئية'}),false);
    assert.equal(ddCtx.isPreliminaryIdeaProject({name:'ج',type:'أخرى',customType:'الأفكار المبدئية',overallStatus:'قيد العمل'}),true);
    assert.equal(ddCtx.isPreliminaryIdeaProject({name:'د',type:'مماشي',overallStatus:'قيد التصميم'}),false);
    for(const marker of ['id="btnIdeas"','الأفكار المبدئية','ideasView=true','function isPreliminaryIdeaProject(project)','function isIdeasProposalsProject(project)','state.filtered.filter(isPreliminaryIdeaProject)','state.filtered.filter(isIdeasProposalsProject)','backAllIdeas','ideas-list-20270102','ideas-split-20270102'])assert(html.includes(marker),marker);
    assert(!html.includes('إجمالي الأفكار المبدئية والمقترحات'),'no combined ideas total');
    assert(html.indexOf('id="btnIdeas"')>html.indexOf('id="btnOpinions"'),'ideas button beside opinions');
    assert(ddCtx.duplicatesExcludedNote(2).includes('استُبعد 2 سجل مكرر'));
    assert.equal(ddCtx.duplicatesExcludedNote(0),'');
    assert(html.includes('big-exec-kpi-cards-20270101'),'big exec/KPI cards marker');
    for(const marker of ['function dedupeStageProjects(projects)','duplicatesExcluded','duplicatesExcludedNote(kpiScopeData()','duplicatesExcludedNote(reportPeriodData(selPeriodKind,selPeriodKey,{includePreliminaryIdeas,includeIdeasProposals})','project-dedupe-20270101'])assert(html.includes(marker),marker);
    // Independent preliminary-ideas toggle in reports + KPI: persisted, wired to data/preview/exports.
    for(const marker of ['ideas-report-toggle-20270102','centralIncludePreliminaryIdeas','centralIncludeIdeasProposals','data-preliminary-ideas-toggle','data-ideas-proposals-toggle',"setIncludePreliminaryIdeas(el.checked)","setIncludeIdeasProposals(el.checked)",'ideas-type-icon-20270102',"ideasTogglesHTML('kpi'",'setIncludePreliminaryIdeas(el.checked);fill()','setIncludeIdeasProposals(el.checked);fill()','setIncludePreliminaryIdeas(input.checked);fill()','setIncludeIdeasProposals(input.checked);fill()','function projectIncludedInReports(project,options)','function reportIncludesPreliminaryIdeas(options)','function reportIncludesIdeasProposals(options)',"['preliminaryIdeas','الأفكار المبدئية']","['ideasProposals','أفكار ومقترحات']"])assert(html.includes(marker),marker);
    {
      // Functional both-states test on the real report data path.
      const sec=(status,actualDate,endDate)=>({status,actualDate,endDate,engineer:'مهندس',engineers:[{name:'مهندس'}]});
      const projects=[
        {id:'g1',name:'حديقة مكتملة',type:'حدائق ومتنزهات',overallStatus:'مكتمل',requestingEntity:'بوشر',startDate:'2027-01-05',endDate:'2027-02-01',architectural:sec('مكتمل','2027-01-20','2027-02-01'),structural:sec('لا يوجد'),services:sec('لا يوجد')},
        {id:'i1',name:'فكرة حديقة جديدة',type:'أفكار ومقترحات',overallStatus:'فكرة مبدئية',requestingEntity:'بوشر',startDate:'2027-01-06',endDate:'2027-02-02',architectural:sec('مكتمل','2027-01-21','2027-02-02'),structural:sec('لا يوجد'),services:sec('لا يوجد')},
        {id:'i2',name:'حديقة بمرحلة فكرة',type:'حدائق ومتنزهات',overallStatus:'فكرة مبدئية',requestingEntity:'السيب',startDate:'2027-01-07',endDate:'2027-02-03',architectural:sec('قيد العمل','','2027-02-03'),structural:sec('لا يوجد'),services:sec('لا يوجد')},
        {id:'i3',name:'مقترح تطوير ساحة',type:'أفكار ومقترحات',overallStatus:'قيد التصميم',requestingEntity:'بوشر',startDate:'2027-01-09',endDate:'2027-02-05',architectural:sec('قيد العمل','','2027-02-05'),structural:sec('لا يوجد'),services:sec('لا يوجد')},
        {id:'e1',name:'معرض قيد العمل',type:'معارض',overallStatus:'قيد العمل',requestingEntity:'مطرح',startDate:'2027-01-08',endDate:'2027-02-04',architectural:sec('قيد العمل','','2027-02-04'),structural:sec('لا يوجد'),services:sec('لا يوجد')}];
      Object.assign(ddCtx,{
        state:{projects,meetings:[],visits:[],users:[],myworks:[]},
        DEPT_MAP:[['architectural','القسم المعماري'],['structural','القسم الإنشائي'],['services','قسم تصميم الخدمات']],
        REPORT_PROJECT_GROUPS:[['gardens','حدائق ومتنزهات'],['walkways','مماشي'],['buildings','مباني ومرافق'],['preliminaryIdeas','الأفكار المبدئية'],['ideasProposals','أفكار ومقترحات'],['exhibitions','معارض'],['initiatives','مبادرات'],['other','أخرى']],
        reportPeriodSpec:(kind,key)=>({kind,key,label:'عام '+key,from:key+'-01-01',to:key+'-12-31'}),
        administrativeWorkForPeriod:()=>({items:[],total:0,done:0,wip:0,logs:0,tasks:0}),
        challengeDataForPeriod:()=>({items:[],total:0,open:0,high:0,byCategory:[],byImpact:{}}),
        isEffectivelyDone:p=>p.overallStatus==='مكتمل',projectIsStopped:()=>false,
        projectActualCompletionDate:p=>p.architectural?.actualDate||'',
        REPORT_GROUP_ICONS:{other:'<path d="M4 4h16v16H4z"/>'},
        ratingAvg:()=>0,inKpiPeriod:()=>true,daysBetween:()=>0,reportStatusFilter:'all',kpiReportOptions:null,kpiScopeData:()=>({projects:[]})});
      const repNames=['reportGroupIcon','reportProjectCategory','reportCategoryGroups','reportProjectTypeName','reportSectionAllowed','normalizeReportStatusFilter','projectMatchesReportStatus','applyReportStatusFilter','reportScopedData','reportPeriodData','countedProjects','secRefDate','deptKpi'];
      vm.runInContext(ast.body.filter(n=>n.type==='FunctionDeclaration'&&repNames.includes(n.id.name)).map(n=>script.slice(n.start,n.end)).join('\n'),ddCtx);
      const withIdeas=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),includePreliminaryIdeas:true});
      assert.equal(withIdeas.projects.length,5);
      assert.equal(withIdeas.byType.get('الأفكار المبدئية'),2,'preliminary own distribution row');
      assert.equal(withIdeas.byType.get('أفكار ومقترحات'),1,'proposals own distribution row');
      assert.equal(withIdeas.byType.get('حدائق ومتنزهات'),1,'garden-status preliminary not in gardens row');
      const withGroups=ddCtx.reportCategoryGroups(withIdeas.projects);
      assert.equal(withGroups.find(g=>g.key==='preliminaryIdeas').projects.length,2);
      assert.equal(withGroups.find(g=>g.key==='ideasProposals').projects.length,1);
      assert.equal(withIdeas.done.length,2);assert.equal(withIdeas.planned.length,5);
      const withoutIdeas=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),includePreliminaryIdeas:false});
      assert.equal(withoutIdeas.projects.length,3,'preliminary excluded, proposals kept');
      assert(!withoutIdeas.projects.some(p=>ddCtx.isPreliminaryIdeaProject(p)));
      assert.equal(withoutIdeas.byType.get('الأفكار المبدئية')||0,0);
      assert.equal(withoutIdeas.byType.get('أفكار ومقترحات'),1,'proposals unaffected by preliminary toggle');
      assert.equal(withoutIdeas.byType.get('حدائق ومتنزهات'),1,'garden-status preliminary also excluded');
      assert.equal(withoutIdeas.done.length,1);assert.equal(withoutIdeas.planned.length,3,'dept done/planned exclude preliminary only');
      assert.equal(ddCtx.reportCategoryGroups(withoutIdeas.projects).some(g=>g.key==='preliminaryIdeas'),false);
      assert.equal(ddCtx.reportCategoryGroups(withoutIdeas.projects).find(g=>g.key==='ideasProposals').projects.length,1);
      const withoutProposals=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),includeIdeasProposals:false});
      assert.equal(withoutProposals.projects.length,4,'proposals excluded, preliminary kept');
      assert.equal(withoutProposals.byType.get('الأفكار المبدئية'),2);
      assert.equal(withoutProposals.byType.get('أفكار ومقترحات')||0,0);
      const withoutBoth=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),includePreliminaryIdeas:false,includeIdeasProposals:false});
      assert.equal(withoutBoth.projects.length,2,'both toggles off excludes both groups');
      // Persisted global drives KPI dept numbers + period data with no explicit option.
      ddCtx.setIncludePreliminaryIdeas(false);
      assert.equal(ddCtx.localStorage._.centralIncludePreliminaryIdeas,'0');
      assert.equal(ddCtx.reportPeriodData('year','2027').projects.length,3);
      assert.equal(ddCtx.deptKpi('architectural').total,3,'dept KPI excludes preliminary only');
      ddCtx.setIncludePreliminaryIdeas(true);
      assert.equal(ddCtx.localStorage._.centralIncludePreliminaryIdeas,'1');
      assert.equal(ddCtx.reportPeriodData('year','2027').projects.length,5);
      assert.equal(ddCtx.deptKpi('architectural').total,5,'dept KPI includes both when on');
      // Toggle HTML reflects state.
      ddCtx.setIncludePreliminaryIdeas(false);ddCtx.setIncludeIdeasProposals(true);
      const togglesHtml=ddCtx.ideasTogglesHTML('x',2,1);
      assert(togglesHtml.includes('data-preliminary-ideas-toggle')&&togglesHtml.includes('data-ideas-proposals-toggle'));
      assert(togglesHtml.includes('الأفكار المبدئية')&&togglesHtml.includes('أفكار ومقترحات')&&togglesHtml.includes('مستبعدة')&&togglesHtml.includes('مفعّلة'));
      assert(togglesHtml.includes('class="kpi-choice ideas-choice"')&&!togglesHtml.includes('class="preliminary-ideas-toggle"'),'ideas toggles are same-size chips, not a wide bar');
      assert.equal(ddCtx.isPreliminaryIdeaProject({name:'هـ',type:'فكرة مبدئية',overallStatus:'قيد التصميم'}),true,'explicit type فكرة مبدئية is preliminary');
      assert.equal(ddCtx.isIdeasProposalsProject({name:'هـ',type:'فكرة مبدئية',overallStatus:'قيد التصميم'}),false);
      assert.equal(ddCtx.localStorage._.centralIncludeIdeasProposals,'1');
      ddCtx.setIncludePreliminaryIdeas(true);
      // Technical opinions: own report section + badge, never duplicated under original category.
      for(const marker of ['tech-opinions-20270102','kpi-counters-opinions-placement-20270102','function isTechnicalOpinionProject(project)','function technicalOpinionBadge(project)',"key:'opinions',title:'الآراء الفنية'",'data-opinions-placement',"opinionsPlacementHTML('rep'","opinionsPlacementHTML('kpi'",'المؤشرات فقط (رقم)','التقرير فقط (أسماء)','التقرير والمؤشرات','لا تظهر',"group.key==='opinions'){packSummaryNameSections"])assert(html.includes(marker),marker);
      const opProjects=[
        {id:'o1',name:'رأي فني في حديقة',type:'حدائق ومتنزهات',overallStatus:'رأي فني',requestingEntity:'بوشر',startDate:'2027-01-05',endDate:'2027-02-01',architectural:sec('قيد العمل','','2027-02-01'),structural:sec('لا يوجد'),services:sec('لا يوجد')},
        {id:'o2',name:'رأي فني في ممشى',type:'مماشي',overallStatus:'رأي فني',requestingEntity:'السيب',startDate:'2027-01-06',endDate:'2027-02-02',architectural:sec('قيد العمل','','2027-02-02'),structural:sec('لا يوجد'),services:sec('لا يوجد')},
        {id:'g2',name:'حديقة عادية',type:'حدائق ومتنزهات',overallStatus:'قيد العمل',requestingEntity:'بوشر',startDate:'2027-01-07',endDate:'2027-02-03',architectural:sec('قيد العمل','','2027-02-03'),structural:sec('لا يوجد'),services:sec('لا يوجد')}];
      ddCtx.state.projects=opProjects;
      const opData=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:[...ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),'opinions'],includePreliminaryIdeas:true});
      assert.equal(opData.projects.length,1,'default opinions placement KPI only: out of report projects');
      assert.equal(opData.opinionsProjects.length,2,'opinions kept for KPI counter');
      assert.equal(opData.byType.get('الآراء الفنية')||0,0,'no opinions distribution row by default');
      assert.deepEqual([...ddCtx.kpiActivityCounters(opData,{selected:['6'],sections:['projects','meetings','visits','administrative']}).map(([l,n])=>l+':'+n)],['الأعمال الإدارية:0','الزيارات:0','الاجتماعات:0','الآراء الفنية:2'],'KPI counters numbers only');
      assert.deepEqual([...ddCtx.kpiActivityCounters(opData,{selected:[],sections:['projects']}).map(([l])=>l)],['الآراء الفنية'],'unchecked counters absent');
      const opReport=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:[...ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),'opinions'],opinionsPlacement:'report'});
      assert.equal(ddCtx.kpiActivityCounters(opReport,{selected:['6'],sections:['projects','meetings','visits','administrative']}).some(([l])=>l==='الآراء الفنية'),false,'report-only placement hides KPI opinions counter');
      const opNone=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:[...ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),'opinions'],opinionsPlacement:'none'});
      assert.equal(opNone.projects.length,1);assert.equal(ddCtx.kpiActivityCounters(opNone,{selected:['6'],sections:['projects']}).length,0,'none placement hides opinions everywhere');
      const opDataBoth=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:[...ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),'opinions'],includePreliminaryIdeas:true,opinionsPlacement:'both'});
      const opGroups=ddCtx.reportCategoryGroups(opDataBoth.projects);
      const opinionsGroup=opGroups.find(g=>g.key==='opinions');
      assert(opinionsGroup&&opinionsGroup.title==='الآراء الفنية'&&opinionsGroup.projects.length===2,'opinions own section with count');
      assert.equal(opGroups.find(g=>g.key==='gardens').projects.length,1,'opinion not duplicated under gardens');
      assert(!opGroups.some(g=>g.key==='walkways'),'opinion not duplicated under walkways');
      assert.equal(opDataBoth.byType.get('الآراء الفنية'),2,'both placement keeps opinions in report data');
      assert.equal(opDataBoth.byType.get('حدائق ومتنزهات'),1);
      assert(ddCtx.technicalOpinionBadge(opProjects[0]).includes('رأي فني'));
      assert.equal(ddCtx.technicalOpinionBadge(opProjects[2]),'');
      assert.equal(ddCtx.reportProjectTypeName(opProjects[0]),'الآراء الفنية');
      const opActive=ddCtx.reportScopedData('year','2027',{statusFilter:'active',groups:[...ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),'opinions'],includePreliminaryIdeas:true});
      assert.equal(opActive.opinionsProjects.length,2,'opinions counter under قيد العمل filter');assert.equal(opActive.projects.filter(ddCtx.isTechnicalOpinionProject).length,0,'opinions out of report by default');
      const opCompleted=ddCtx.reportScopedData('year','2027',{statusFilter:'completed',groups:[...ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),'opinions'],includePreliminaryIdeas:true});
      assert.equal(opCompleted.projects.length,0,'opinions excluded under مكتمل filter');assert.equal(opCompleted.opinionsProjects.length,0);
      // Preliminary ideas placement mirrors opinions: kpi number / report names / both / none.
      for(const marker of ['exec-numbers-20270102','exec-many','showOpinions','showPreliminary',"[opinionsCount,'آراء فنية']","[preliminaryCount,'أفكار مبدئية']"])assert(html.includes(marker),marker);
      for(const marker of ['ideas-placement-opinions-total-20270102','data-preliminary-ideas-placement',"preliminaryIdeasPlacementHTML('rep'","preliminaryIdeasPlacementHTML('kpi'",'centralPreliminaryIdeasPlacement',"group.key==='preliminaryIdeas'){packSummaryNameSections"])assert(html.includes(marker),marker);
      ddCtx.state.projects=projects;
      const ideaGroups=ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]);
      const ideasKpi=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:ideaGroups,preliminaryIdeasPlacement:'kpi'});
      assert.equal(ideasKpi.projects.length,3,'ideas kpi-only out of report projects');
      assert.equal(ideasKpi.preliminaryIdeasProjects.length,2,'ideas kept for KPI counter');
      assert.equal(ideasKpi.byType.get('الأفكار المبدئية')||0,0,'no ideas distribution row kpi-only');
      assert.equal(ideasKpi.byType.get('أفكار ومقترحات'),1,'proposals unaffected by ideas placement');
      assert(ddCtx.kpiActivityCounters(ideasKpi,{selected:['6'],sections:['projects']}).some(([l,n])=>l==='الأفكار المبدئية'&&n===2),'ideas KPI counter number');
      const ideasReport=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:ideaGroups,preliminaryIdeasPlacement:'report'});
      assert.equal(ideasReport.projects.length,5,'ideas report-only in report');
      assert(!ddCtx.kpiActivityCounters(ideasReport,{selected:['6'],sections:['projects']}).some(([l])=>l==='الأفكار المبدئية'),'report-only hides ideas KPI counter');
      const ideasNone=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:ideaGroups,preliminaryIdeasPlacement:'none'});
      assert.equal(ideasNone.projects.length,3);
      assert(!ddCtx.kpiActivityCounters(ideasNone,{selected:['6'],sections:['projects']}).some(([l])=>l==='الأفكار المبدئية'),'none hides ideas everywhere');
      const ideasBoth=ddCtx.reportScopedData('year','2027',{statusFilter:'all',groups:ideaGroups,preliminaryIdeasPlacement:'both'});
      assert.equal(ideasBoth.projects.length,5);
      assert(ddCtx.kpiActivityCounters(ideasBoth,{selected:['6'],sections:['projects']}).some(([l,n])=>l==='الأفكار المبدئية'&&n===2),'both shows ideas counter and report');
      ddCtx.setPreliminaryIdeasPlacement('kpi');
      assert.equal(ddCtx.localStorage._.centralPreliminaryIdeasPlacement,'kpi','ideas placement persisted');
      ddCtx.setPreliminaryIdeasPlacement('both');
      // Opinions keep their number inside period total (مشاريع خلال العام), not completed/active.
      ddCtx.state.projects=opProjects;
      const opMetricsNames=['reportProjectMetrics'];
      vm.runInContext(ast.body.filter(n=>n.type==='FunctionDeclaration'&&opMetricsNames.includes(n.id.name)).map(n=>script.slice(n.start,n.end)).join('\n'),ddCtx);
      const mKpi=ddCtx.reportProjectMetrics(opData);
      assert.equal(mKpi.total,3,'opinions counted in period total kpi-only');
      assert.equal(mKpi.completed,0,'opinions not counted completed');
      assert.equal(mKpi.active,1,'opinions not counted active');
      const mBoth=ddCtx.reportProjectMetrics(opDataBoth);
      assert.equal(mBoth.total,3,'opinions counted once in total both');
      assert.equal(mBoth.completed,0);assert.equal(mBoth.active,1);
      const mNone=ddCtx.reportProjectMetrics(opNone);
      assert.equal(mNone.total,1,'opinions none placement out of total');
      // Unchecked = absent everywhere: opinions checkbox off, sections off, KPI elements filtered.
      const noOpinions=ddCtx.reportScopedData('year','2027',{statusFilter:'all',sections:['projects'],groups:ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0])});
      assert.equal(noOpinions.projects.length,1,'opinions checkbox off hides opinions');
      assert.equal(noOpinions.byType.get('الآراء الفنية')||0,0);
      const noProjects=ddCtx.reportScopedData('year','2027',{statusFilter:'all',sections:['administrative'],groups:[...ddCtx.REPORT_PROJECT_GROUPS.map(x=>x[0]),'opinions']});
      assert.equal(noProjects.projects.length,0,'projects section off empties projects');
      vm.runInContext(ast.body.filter(n=>n.type==='FunctionDeclaration'&&n.id.name==='effectiveKpiElements').map(n=>script.slice(n.start,n.end)).join('\n'),ddCtx);
      ddCtx.KPI_SECTION_OPTIONS=[['1'],['2'],['3'],['4'],['5'],['6']];
      assert.deepEqual([...ddCtx.effectiveKpiElements(['1','2','3','4','5','6'],{sections:['administrative']})],['6'],'projects off removes KPI 1-5');
      assert.deepEqual([...ddCtx.effectiveKpiElements(['1','2','3','4','5','6'],{sections:['projects','meetings']})],['1','2','3','4','5'],'administrative off removes KPI 6');
      assert.deepEqual([...ddCtx.effectiveKpiElements(['2','6'],{sections:['projects','administrative']})],['2','6']);
      for(const marker of ['checkboxes-respected-20270102',"['projects','المشاريع']",'data-opinions-placement','function effectiveKpiElements(selected,options)','kpiReportOptions','reportOptions:config()','kpiElements:effectiveKpiElements','sectionOn(\'administrative\')&&elementOn(\'6\')',"kpiScopeSectionAllowed('meetings')"])assert(html.includes(marker),marker);
      assert(!html.includes('المشاريع (دون الأفكار المبدئية'),'projects chip renamed to المشاريع only');
    }
  }
  // «المشاريع» once at the head of the list; later slides carry their category alone.
  const slideTitles=ctx.renumberReportSlides([
    ['الملخص التنفيذي','<p>ملخص</p>'],
    ['المشاريع','<h3>حدائق ومتنزهات · مكتملة</h3>'],
    ['المشاريع','<h3><span><svg></svg></span> مماشي · مكتملة</h3>'],
    ['المشاريع + تحديات قائمة','<h3>معارض · قيد العمل</h3>'],
    ['تحديات قائمة','<p>تحديات</p>']
  ]).map(([title])=>title);
  assert.deepEqual(slideTitles,['الملخص التنفيذي','01 / المشاريع','مماشي · مكتملة','معارض · قيد العمل','02 / تحديات قائمة'],'merged slide heading belongs to its first section, challenges title stays above challenges');
  assert.equal(slideTitles.filter(t=>t.includes('المشاريع')).length,1);
  for(const marker of ['no-continued-20270102','projects-title-once-20270102','merged-slide-titles-20270102','02 / الحالة','04 / الأنواع'])assert(html.includes(marker),marker);
  // No duplicate big slide title above the category head (icon + count circle + percentage bar).
  assert(html.includes('no-duplicate-slide-title-20270102'));
  {
    const frameCtx={console,REPORT_ORGANIZATION:'بلدية مسقط',reportEsc:x=>String(x),reportToday:()=>'02-01-2027'};
    vm.createContext(frameCtx);
    vm.runInContext(ast.body.filter(n=>n.type==='FunctionDeclaration'&&n.id.name==='slideFrame').map(n=>script.slice(n.start,n.end)).join('\n'),frameCtx);
    const catHead='<div class="pr-group"><div style="display:flex"><h3 style="margin:0;font-size:19px;color:#1e7a4f">🌿 حدائق ومتنزهات · مكتملة</h3><span>28</span></div></div>';
    const framed=frameCtx.slideFrame('حدائق ومتنزهات · مكتملة',catHead,2,8);
    assert.equal((framed.match(/حدائق ومتنزهات · مكتملة/g)||[]).length,1,'big duplicate title removed, icon head kept');
    assert(framed.includes('font-size:19px')&&framed.includes('>28<'),'icon head with count kept');
    const challenges=frameCtx.slideFrame('02 / تحديات قائمة','<section class="pr-section"><div class="pr-title"><span>02</span><h2>تحديات الدائرة</h2></div></section>',3,8);
    assert(!challenges.includes('تحديات قائمة')&&challenges.includes('تحديات الدائرة'),'challenges big title removed');
    const meetings=frameCtx.slideFrame('الاجتماعات','<div class="pr-activity-list"></div>',4,8);
    assert(meetings.includes('<h2>الاجتماعات</h2>'),'slide without its own head keeps its title');
  }
  const mergedTitles=ctx.renumberReportSlides([
    ['تحديات قائمة + الأعمال الإدارية','<div class="pr-title"><span>تحديات</span><h2>تحديات الدائرة</h2></div><div class="pr-title"><span>إداري</span><h2>أعمال التنسيق</h2></div>'],
    ['الأعمال الإدارية + الاجتماعات','<div class="pr-title"><span>إداري</span><h2>أعمال التنسيق</h2></div>'],
    ['الآراء الفنية + تحديات قائمة','<h3>الآراء الفنية</h3><div class="pr-title"><span>تحديات</span><h2>تحديات الدائرة</h2></div>']
  ]);
  assert.deepEqual(mergedTitles.map(([title])=>title),['01 / تحديات قائمة','02 / الأعمال الإدارية','04 / الآراء الفنية'],'every merged slide is headed by its first section');
  assert(mergedTitles[0][1].includes('<span>01</span><h2>تحديات الدائرة</h2>')&&mergedTitles[0][1].includes('<span>02</span><h2>أعمال التنسيق</h2>'),'internal section badges keep their own ordinals');
  // Period card label follows the chosen period, never فرض الشهر على السنوي.
  assert.equal(ctx.reportProjectWording(107,'period','year'),'مشاريع خلال العام');
  assert.equal(ctx.reportProjectWording(1,'period','year'),'مشروع خلال العام');
  assert.equal(ctx.reportProjectWording(7,'period','month'),'مشاريع خلال الشهر');
  assert.equal(ctx.reportProjectWording(7,'period','quarter'),'مشاريع خلال الربع');
  assert.equal(ctx.reportProjectWording(7,'period','half'),'مشاريع خلال نصف العام');
  assert.equal(ctx.reportProjectWording(7,'period','all'),'مشاريع في كل الفترات');
  assert.equal(ctx.reportProjectWording(7,'count'),'مشاريع');
  for(const marker of ['period-label-20270102',"reportProjectWording(reportProjectMetrics(d).total,'period',d.kind)","reportProjectWording(projectTotals.total,'period',d.kind)","reportProjectWording(m.total,'period',kind)","reportProjectWording(total,'period',d.kind)"])assert(html.includes(marker),marker);
  assert(html.includes('no-scope-priorities-20270102'));assert(!html.includes('نطاق التقرير')&&!html.includes('أولويات المتابعة')&&!html.includes('pr-exec-story')&&!html.includes('pr-priorities'),'scope/priorities cards removed everywhere');
  assert(!html.includes('02 / المشاريع')&&!html.includes('وضع المشاريع')&&!html.includes('04 / أنواع المشاريع</span>'));
  const card=ctx.deptCard('الإنشائي','structural',original);
  assert(!html.includes('act-assign'));assert(!html.includes('function openProjectAssignment'));
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
  const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<form>'+card+'</form>');
  assert.equal(await page.locator('.eng-multi input:disabled').count(),0);
  assert.equal(await page.locator('select[name=str_status]').isDisabled(),true);
  assert.equal(await page.locator('textarea[name=str_notes]').isDisabled(),true);
  await page.locator('.eng-multi input').check();
  assert.equal(await page.locator('.eng-multi input').isChecked(),true);
  page.on('dialog',d=>d.accept('شريحة اختبار'));
  await page.setContent(ctx.projectPresentationHTML({name:'مشروع تجريبي',architectural:{}}));
  assert.equal(await page.locator('.page').count(),3);
  await page.locator('#addPresentationSlide').click();await page.locator('#addPresentationSlide').click();
  assert.equal(await page.locator('.page').count(),5);
  assert.equal(await page.locator('.page').last().locator('.visual-grid > .image-group').count(),2);
  await page.locator('.page').last().locator('.add-drawing').click();
  assert.equal(await page.locator('.page').last().locator('.visual-grid > .image-group').count(),3);
  await page.locator('.page').last().locator('.rename-drawing').first().click();
  assert.equal(await page.locator('.page').last().locator('.caption').first().textContent(),'شريحة اختبار');
  const captureSave=async()=>{await page.evaluate(()=>{URL.createObjectURL=blob=>{window.savedHtml=blob.text();return 'blob:test';};HTMLAnchorElement.prototype.click=function(){};});await page.locator('#savePresentation').click();return page.evaluate(()=>window.savedHtml);};
  const saved=await captureSave();
  await page.setContent(saved);assert.equal(await page.locator('.page').count(),5);
  await page.locator('#addPresentationSlide').click();assert.equal(await page.locator('.page').count(),6);
  let pdf=await page.pdf({preferCSSPageSize:true,printBackground:true});
  assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,6);
  await page.setContent(ctx.projectPosterHTML({name:'مشروع تجريبي'}));
  assert.equal(await page.locator('#posterSize').inputValue(),'A1');
  const checkPdf=async(w,h)=>{
    const geometry=await page.locator('.poster-sheet').evaluate(el=>({w:el.offsetWidth,h:el.offsetHeight}));
    assert(Math.abs(geometry.w-w*96/25.4)<2);assert(Math.abs(geometry.h-h*96/25.4)<2);
    const bytes=await page.pdf({preferCSSPageSize:true,printBackground:true});
    const str=bytes.toString('latin1');assert.equal((str.match(/\/Type \/Page\b/g)||[]).length,1);
    const box=str.match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);assert(box);
    assert(Math.abs(Number(box[1])-w*72/25.4)<2);assert(Math.abs(Number(box[2])-h*72/25.4)<2);
  };
  await checkPdf(594,841);if(process.env.SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'poster-portrait.png'),fullPage:true});
  await page.locator('#posterDirection').selectOption('landscape');await checkPdf(841,594);if(process.env.SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'poster-landscape.png'),fullPage:true});
  await page.locator('#posterSize').selectOption('A3');await checkPdf(420,297);
  await page.locator('#posterSize').selectOption('custom');
  await page.locator('#posterWidth').fill('500');await page.locator('#posterHeight').fill('700');await page.locator('#posterHeight').dispatchEvent('change');await checkPdf(700,500);
  const posterSaved=await captureSave();await page.setContent(posterSaved);
  assert.equal(await page.locator('#posterSize').inputValue(),'custom');await checkPdf(700,500);
  await page.locator('#posterWidth').fill('0');await page.locator('#posterWidth').dispatchEvent('change');assert(await page.locator('#printPresentation').isDisabled());
  assert.deepEqual(errors,[]);await browser.close();
  console.log('PASS: syntax, all department heads selecting engineers across departments, unchanged non-head permissions, section field isolation, enabled engineer checkboxes with locked status/notes, removed separate assignment button, dynamic slides, editable save/reopen, six-page print, A1/A3/landscape/custom PDF geometry and saved settings. No production data accessed.');
}
main().catch(e=>{console.error(e);process.exit(1);});

