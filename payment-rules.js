"use strict";
const PIX_DEPOSIT_MIN=2500, PIX_WITHDRAW_MIN=3000, USDT_MIN_UNITS=2000000000n, FEE_PERCENT=10;
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function fee(amount,bps=1000){if(!Number.isSafeInteger(amount)||amount<0||!Number.isInteger(bps)||bps<0||bps>1000)throw fail("Valor ou taxa inválida.");return Number((BigInt(amount)*BigInt(bps)+5000n)/10000n)}
function net(row){const gross=Number(row.amount_cents),f=Number(row.fee_cents??0);if(!Number.isSafeInteger(gross)||!Number.isSafeInteger(f)||f<0||f>=gross)throw fail("Taxa de operação inválida.",409);return gross-f}
function pixMinimum(kind,amount){const min=kind==="withdraw"?PIX_WITHDRAW_MIN:PIX_DEPOSIT_MIN;if(amount<min)throw fail("Valor mínimo de "+(kind==="withdraw"?"saque: R$ 30,00.":"depósito: R$ 25,00."));return amount}
function rateMicros(rate){const n=Number(rate);if(!Number.isFinite(n)||n<0.01||n>1000)return null;return Math.round(n*1e6)}
function minBrl(micros){if(!Number.isSafeInteger(micros)||micros<=0)throw fail("Cotação USDT indisponível. Tente novamente.",503);return Number((20n*BigInt(micros)*100n+999999n)/1000000n)}
function estimateUnits(amount,micros){if(!Number.isSafeInteger(micros)||micros<=0)throw fail("Cotação USDT indisponível.",503);return (BigInt(amount)*1000000000000n/BigInt(micros)).toString()}
function cryptoMinimum(amount,micros){if(amount<minBrl(micros))throw fail("Valor mínimo: 20 USDT (antes da taxa no saque). Confira a cotação atual.");return amount}
module.exports={PIX_DEPOSIT_MIN,PIX_WITHDRAW_MIN,USDT_MIN_UNITS,FEE_PERCENT,fee,net,pixMinimum,rateMicros,minBrl,estimateUnits,cryptoMinimum};
