const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
const setup=()=>loadBattle({modules:true,interactive:true,userAgent:'A real browser'});

test('every fleet has a distinct silhouette and the saved card paints the same paths as the HUD',()=>{
  const b=setup(),shapes=new Set(),paints=[];
  const g={save(){},restore(){},translate(){},scale(){},fill(path,rule){
    assert.equal(rule,'evenodd');
    paints.push([this.fillStyle,path.data]);
  }};
  b.context.g=g;
  assert.equal(b.run('paintFleetEmblem(g,0,0,0,24)'),false,'text fallback without Path2D');
  b.context.Path2D=class{constructor(data){this.data=data;}};
  const count=b.run('RACE_DEFS.length');
  assert.equal(b.run('fleetMarks.length'),count);
  for(let i=0;i<count;i++){
    const svg=b.run('fleetEmblem('+i+',22)');
    assert.match(svg,/width='22' height='22'/);
    assert.match(svg,/aria-hidden='true'/);
    assert.doesNotMatch(svg,/\bid=|href=|<image/);
    const paths=Array.from(svg.matchAll(/<path fill='([^']+)' d='([^']+)'/g),m=>[m[1],m[2]]);
    assert.ok(paths.length>=3);
    shapes.add(paths[0][1]);
    paints.length=0;
    assert.equal(b.run('paintFleetEmblem(g,'+i+',10,20,38)'),true);
    assert.deepEqual(paints,paths);
  }
  assert.equal(shapes.size,count);
});

test('badge selection uses the native fleet and ally choices and closes only the top dialog',()=>{
  const b=setup(),get=id=>b.elements.get(id),book=get('fleetBook'),grid=get('fleetGrid');
  book.showModal=()=>{book.open=true;};
  book.close=()=>{book.open=false;};
  get('menuCurate').dispatch('click');
  const count=b.run('RACE_DEFS.length');
  function choose(side,ally,race){
    const select=get((ally?'ally':'pick')+(side?'B':'A'));
    b.run('openFleetBook('+side+','+ally+')');
    assert.ok(book.open);
    assert.equal(grid.querySelectorAll('button[data-race]').length,count+(ally?2:1));
    assert.equal(grid.querySelector('button[aria-pressed=true]').dataset.race,select.value);
    const button=grid.querySelector('button[data-race="'+race+'"]');
    button.querySelector('svg').dispatch('click');
    assert.equal(select.value,String(race));
    assert.equal(book.open,false);
    assert.ok(get('pick').classList.contains('on'));
  }
  choose(0,false,26);choose(1,false,27);
  assert.deepEqual(Array.from(b.run('pickMain')),[26,27]);
  choose(0,false,5);choose(1,false,18);
  choose(0,true,24);choose(1,true,-1);
  assert.deepEqual(Array.from(b.run('pickMain')),[5,18]);
  assert.deepEqual(Array.from(b.run('pickAlly')),[24,-1]);
  choose(0,false,-1);choose(1,true,-2);
  assert.deepEqual(Array.from(b.run('pickMain')),[-1,18]);
  assert.deepEqual(Array.from(b.run('pickAlly')),[24,-2]);
  b.run('openFleetBook(1);dismissTopMenu()');
  assert.equal(book.open,false);
  assert.ok(get('pick').classList.contains('on'));
  assert.equal(b.run('ships.length'),0);
});
