import { createContext } from 'react';

// A direct request URL has no parent route. Let the loaded breadcrumb identify it.
export type RequestParent = '/agent' | '/my-requests';
export const RequestNavigation = createContext<(parent: RequestParent | null) => void>(() => {});
