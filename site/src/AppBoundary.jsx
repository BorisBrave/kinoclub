import React from 'react';

export class AppBoundary extends React.Component {
  state={error:''};
  static getDerivedStateFromError(error){return {error:error?.message||'Ошибка запуска интерфейса.'};}
  render(){
    if(!this.state.error)return this.props.children;
    const fresh=new URL(location.href);
    fresh.searchParams.set('refresh',String(Date.now()));
    return <main className="empty-state" role="alert"><h1>Не удалось открыть киноклуб</h1><p>Произошла ошибка интерфейса. Голоса и подборка сохранены на сервере.</p><a className="primary-button" href={fresh.href}>Обновить страницу</a><details className="small muted"><summary>Сведения об ошибке</summary><p>{this.state.error}</p></details></main>;
  }
}
