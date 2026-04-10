import type { CustomersRepo } from './repo.js';

export interface CustomersServiceDeps {
  repo: CustomersRepo;
}

export async function findByPhoneService(deps: CustomersServiceDeps, phone: string) {
  const customer = await deps.repo.findByPhone(phone);
  if (!customer) return { customer: null, leads: [] };
  const leads = await deps.repo.listLeadsForCustomer(customer.id);
  return { customer, leads };
}
