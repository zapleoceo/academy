import { Component, type ReactNode } from 'react';

/** Файл страницы не загрузился, например пропала связь: объясняем и даём повторить вместо пустого экрана. */
export class LoadBoundary extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  override state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  override render() {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <div className="page narrow" role="alert">
        <h1>Страница не загрузилась</h1>
        <p className="lead">Проверь связь и попробуй ещё раз. Пройденное сохранено.</p>
        <div className="actions">
          <button type="button" className="button primary" onClick={() => window.location.reload()}>Обновить</button>
        </div>
      </div>
    );
  }
}
