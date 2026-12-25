const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({ico:()=>'',console});
vm.runInContext(fs.readFileSync('public/archive-ui.js','utf8'),context);
assert.match(vm.runInContext('legacyHero({legacy_balance_cents:50182})',context),/R\$\s501,82/);
assert.match(vm.runInContext('legacyHero({legacy_balance_cents:0})',context),/R\$\s0,00/);
assert.match(vm.runInContext('legacyHero(null)',context),/Consulta indisponível/);
assert.doesNotMatch(vm.runInContext('legacyHero({legacy_balance_cents:50182})',context),/0 cr\.|Créditos disponíveis/);
const html=fs.readFileSync('public/index.html','utf8');
for(const p of ['adminCheckin','adminCoupons','adminWithdrawals','referral','commissions']){assert.match(html,new RegExp('admin-only" data-page="'+p+'"'));assert.equal(vm.runInContext('Object.hasOwn(archiveAdminPages,'+JSON.stringify(p)+')',context),true);}
console.log('PASS: BRL hero and restored administrative navigation (static UI test)');

for(const file of ['public/store-ui.js','public/index.html','public/archive-ui.js'])assert.doesNotMatch(fs.readFileSync(file,'utf8'),/cr\.|crédito|pontos de loja/i);
assert.match(html,/BRL 3/);
assert.match(fs.readFileSync('server.js','utf8'),/version:"BRL-3"/);
