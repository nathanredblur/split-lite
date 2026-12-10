import React from 'react';

/**
 * Groups a sign-in's fields. Native needs nothing around them; web wraps them in a `<form>` in
 * `Form.web.tsx`, which browsers want before they offer to fill or save a password.
 */
export const Form: React.FC<{ children: React.ReactNode }> = ({ children }) => <>{children}</>;
