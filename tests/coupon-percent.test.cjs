const assert=require('node:assert/strict'),p=require('../coupon-percent'),c=require('../commerce');
assert.equal(p.basis('8,79'),879);assert.equal(p.basis('10'),1000);assert.equal(p.discount(15000,1000),1500);assert.equal(p.discount(85000,879),7472);assert.throws(()=>p.basis('100'));assert.throws(()=>p.basis('1.001'));assert.throws(()=>p.basis('0'));assert.throws(()=>p.discount(1,5000));
assert.deepEqual(c.percentInput({code:'promo10',percent:'10',max_uses:5,valid_until:'2027-01-31',active:true}),['PROMO10',1000,5,'2027-01-31',true]);
console.log('PASS percentual, centavos, validação e limites');
