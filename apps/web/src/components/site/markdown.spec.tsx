import { render, screen } from '@testing-library/react';
import { Markdown } from './markdown';

describe('<Markdown />', () => {
  it('renders ## and ### as headings', () => {
    const { container } = render(<Markdown source={'## Getting started\n### Details'} />);
    expect(container.querySelectorAll('h2')).toHaveLength(2);
    expect(screen.getByText('Getting started')).toBeInTheDocument();
  });

  it('leaves a single # as body text — the article title is rendered by the page', () => {
    const { container } = render(<Markdown source="# Article title" />);
    expect(container.querySelector('h2')).toBeNull();
    expect(container.querySelector('p')).toBeInTheDocument();
  });

  it('groups consecutive bullets into one list and ends it at a blank line', () => {
    const { container } = render(
      <Markdown source={'- one\n- two\n\nA paragraph.\n\n* three'} />,
    );
    const lists = container.querySelectorAll('ul');
    expect(lists).toHaveLength(2);
    expect(lists[0].querySelectorAll('li')).toHaveLength(2);
    expect(lists[1].querySelectorAll('li')).toHaveLength(1);
  });

  it('treats numbered items as list items too', () => {
    const { container } = render(<Markdown source={'1. first\n2. second'} />);
    expect(container.querySelectorAll('li')).toHaveLength(2);
  });

  it('closes an open list before a following heading', () => {
    const { container } = render(<Markdown source={'- one\n## Next section'} />);
    expect(container.querySelectorAll('li')).toHaveLength(1);
    expect(container.querySelector('h2')?.textContent).toBe('Next section');
  });

  it('renders **bold** inline without swallowing the surrounding text', () => {
    render(<Markdown source="Plans start at **$99** per month." />);
    expect(screen.getByText('$99').tagName).toBe('STRONG');
    expect(screen.getByText(/Plans start at/)).toBeInTheDocument();
    expect(screen.getByText(/per month/)).toBeInTheDocument();
  });

  it('normalises CRLF so Windows-authored articles do not gain stray blank lines', () => {
    const { container } = render(<Markdown source={'- one\r\n- two'} />);
    expect(container.querySelectorAll('ul')).toHaveLength(1);
    expect(container.querySelectorAll('li')).toHaveLength(2);
  });

  it('renders nothing for empty input rather than an empty paragraph', () => {
    const { container } = render(<Markdown source="" />);
    expect(container.querySelector('div')?.children).toHaveLength(0);
  });

  // Article bodies come from knowledge-base-service, i.e. from a tenant author.
  // This renderer is safe because it builds React elements rather than HTML;
  // that property is easy to lose to a well-meaning `dangerouslySetInnerHTML`.
  it('escapes HTML in the source instead of rendering it', () => {
    const { container } = render(
      <Markdown source={'<img src=x onerror="alert(1)"> and <b>bold</b>'} />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">');
  });
});
