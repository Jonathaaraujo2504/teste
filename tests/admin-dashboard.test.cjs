const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/admin-dashboard-ui.js', 'utf8');
const sandbox = {
  esc: value => String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),
  ico: name => '<i>'+name+'</i>', page: 'customers', user: {name:'Ana Silva'},
  dateTime: value => String(value ?? '—'), retailStatus: value => value,
  demoMoney: value => 'R$ '+(value/100).toFixed(2), viewMoney: value => String(value),
  archiveSection: () => '', productCard: () => '<article>Produto</article>',
  table: (headers, rows) => '<table>'+rows.map(row=>'<tr>'+row.join('')+'</tr>').join('')+'</table>'
};
vm.createContext(sandbox);
vm.runInContext(source,sandbox);
const rows = [{name:'João',active:true},{name:'Maria',active:false},{name:'José',active:true}];
assert.equal(sandbox.opsFilterRows(rows,'all','jo',()=>true,x=>x.name).length,2);
assert.equal(sandbox.opsFilterRows(rows,'active','jose',(x,f)=>x.active,x=>x.name).length,1);
assert.ok(sandbox.opsPerson('<script>alert(1)</script>').includes('&lt;script&gt;'));
assert.ok(!sandbox.opsPerson('<script>alert(1)</script>').includes('<script>'));
const root = {innerHTML:'',querySelector:()=>null};
sandbox.opsRenderCustomers(root,[{name:'Ana',purchases:1,linked_ids:[2],created_at:new Date().toISOString()}]);
assert.match(root.innerHTML,/Diretório de clientes/);
assert.match(root.innerHTML,/IP vinculado/);
sandbox.opsRenderTeam(root,[{name:'Ana',role:'admin',owner:true}]);
assert.match(root.innerHTML,/Proprietários/);
sandbox.opsRenderOrders(root,[{status:'paid',access_status:'active',total_cents:800}],[]);
assert.match(root.innerHTML,/R\$ 8\.00/);
sandbox.opsRenderOverview(root,{catalog:2,orders:1,active:1,customers:1,recent:[]},[]);
assert.match(root.innerHTML,/Olá, Ana/);
sandbox.opsRenderProducts(root,[{active:true,stock:5}]);
assert.match(root.innerHTML,/Estoque total/);
sandbox.opsRenderCategories(root,[{active:true}]);
assert.match(root.innerHTML,/Categorias cadastradas/);
const elements={};
const list={querySelector:key=>elements[key]??=( {innerHTML:'',textContent:'',disabled:false} ),querySelectorAll:()=>[]};
sandbox.mountOpsList(list,{rows,headers:['Cliente'],row:x=>[x.name],pageSize:2,search:x=>x.name});
assert.match(elements['[data-ops-body]'].innerHTML,/João/);
assert.equal(elements['[data-ops-next]'].disabled,false);
elements['[data-ops-next]'].onclick();
assert.match(elements['[data-ops-body]'].innerHTML,/José/);
assert.equal(elements['[data-ops-next]'].disabled,true);
elements['[data-ops-search]'].oninput({target:{value:'maria'}});
assert.match(elements['[data-ops-body]'].innerHTML,/Maria/);
assert.equal(elements['[data-ops-count]'].textContent,'1 registros');
assert.match(fs.readFileSync('public/index.html','utf8'),/admin-dashboard\.css/);
assert.match(fs.readFileSync('public/index.html','utf8'),/admin-dashboard-ui\.js/);
assert.match(fs.readFileSync('public/app.js','utf8'),/admin-theme/);
console.log('PASS admin dashboard render, escaping, filters and pagination');
