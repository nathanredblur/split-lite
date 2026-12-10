import React from 'react';

/** Doesn't take part in layout: the fields' own view keeps its flex styles. */
const style = { display: 'contents' } as const;

/**
 * A `<form>` around a sign-in's fields, so password managers (Safari's included) recognise them.
 * The screen submits through its button and the fields' return key, never by a page reload.
 */
export const Form: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <form style={style} onSubmit={(event) => event.preventDefault()}>
    {children}
  </form>
);
