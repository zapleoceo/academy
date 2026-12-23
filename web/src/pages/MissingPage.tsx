import { href } from '../lib/route';

export function MissingPage() {
  return (
    <div className="page narrow">
      <h1>Такой страницы нет</h1>
      <p className="lead">Возможно, в адресе опечатка.</p>
      <a className="button primary" href={href.home}>На главную</a>
    </div>
  );
}
