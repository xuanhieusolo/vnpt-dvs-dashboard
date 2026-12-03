const { num, clean, normalizeUnit, isKnownUnit, sortUnits, monthElapsed } = require('../util');
const { SHEETS } = require('../config');

async function buildB2A(reader, refDate) {
  const v = await reader.getRows(SHEETS.B2A);
  if (!v || !v.length) return { units: [], employees: [], totals: {}, elapsed: monthElapsed(refDate) };

  // Chi 1 dong tieu de; khong phai moi don vi deu co mat trong block nay (vd thieu TT GP) nen loc
  // theo danh sach don vi hop le thay vi gia dinh 1 khoang dong co dinh.
  const units = [];
  for (let i = 1; i < v.length; i++) {
    const row = v[i] || [];
    const unit = normalizeUnit(row[1]);
    if (!isKnownUnit(unit)) continue;
    const planExisting = num(row[3]);
    const planExistingSuccess = num(row[4]);
    const planPotential = num(row[5]);
    const planPotentialSuccess = num(row[6]);
    const actualExisting = num(row[7]);
    const actualExistingSuccess = num(row[8]);
    const actualPotential = num(row[9]);
    const actualPotentialSuccess = num(row[10]);
    if (![planExisting, planPotential, actualExisting, actualPotential].some(Boolean)) continue;
    units.push({
      unit,
      existing: { plan: planExisting, successPlan: planExistingSuccess, actual: actualExisting, success: actualExistingSuccess, achievement: planExisting ? actualExisting / planExisting : 0, successRate: actualExisting ? actualExistingSuccess / actualExisting : 0 },
      potential: { plan: planPotential, successPlan: planPotentialSuccess, actual: actualPotential, success: actualPotentialSuccess, achievement: planPotential ? actualPotential / planPotential : 0, successRate: actualPotential ? actualPotentialSuccess / actualPotential : 0 },
      totalApproach: actualExisting + actualPotential,
      totalSuccess: actualExistingSuccess + actualPotentialSuccess
    });
  }

  const employees = [];
  let empHeader = -1;
  for (let i = 0; i < v.length; i++) {
    if (clean((v[i] || [])[15]).toUpperCase() === 'ĐVBH') { empHeader = i; break; }
  }
  if (empHeader >= 0) {
    for (let i = empHeader + 2; i < v.length; i++) {
      const row = v[i] || [];
      const unit = normalizeUnit(row[15]);
      const code = clean(row[16]);
      const name = clean(row[17]);
      if (!unit || !name) continue;
      const planExisting = num(row[18]), planExistingSuccess = num(row[19]);
      const planPotential = num(row[20]), planPotentialSuccess = num(row[21]);
      const actualExisting = num(row[22]), actualExistingSuccess = num(row[23]);
      const actualPotential = num(row[24]), actualPotentialSuccess = num(row[25]);
      const total = actualExisting + actualPotential;
      employees.push({
        unit, code, name,
        planExisting, planExistingSuccess, planPotential, planPotentialSuccess,
        actualExisting, actualExistingSuccess, actualPotential, actualPotentialSuccess,
        totalApproach: total,
        totalSuccess: actualExistingSuccess + actualPotentialSuccess,
        achievementExisting: planExisting ? actualExisting / planExisting : 0,
        achievementPotential: planPotential ? actualPotential / planPotential : 0
      });
    }
  }

  const totals = {
    existingPlan: units.reduce((s, x) => s + x.existing.plan, 0),
    existingActual: units.reduce((s, x) => s + x.existing.actual, 0),
    existingSuccess: units.reduce((s, x) => s + x.existing.success, 0),
    potentialPlan: units.reduce((s, x) => s + x.potential.plan, 0),
    potentialActual: units.reduce((s, x) => s + x.potential.actual, 0),
    potentialSuccess: units.reduce((s, x) => s + x.potential.success, 0)
  };
  totals.totalPlan = totals.existingPlan + totals.potentialPlan;
  totals.totalActual = totals.existingActual + totals.potentialActual;
  totals.totalSuccess = totals.existingSuccess + totals.potentialSuccess;
  totals.achievement = totals.totalPlan ? totals.totalActual / totals.totalPlan : 0;
  totals.successRate = totals.totalActual ? totals.totalSuccess / totals.totalActual : 0;

  return {
    elapsed: monthElapsed(refDate),
    totals,
    units: sortUnits(units),
    employees: employees.sort((a, b) => b.totalApproach - a.totalApproach || b.totalSuccess - a.totalSuccess)
  };
}

module.exports = { buildB2A };
