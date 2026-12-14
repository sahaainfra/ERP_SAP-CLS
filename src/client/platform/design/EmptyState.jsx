import IconBox from './IconBox.jsx';

export function EmptyState({ icon = 'erp.action.inbox', title, help, action, testid }) {
  return <div className="ui-empty" data-testid={testid}>
    <IconBox name={icon} tint="blue" box={40} size={24} />
    <strong>{title}</strong>
    {help && <p className="muted">{help}</p>}
    {action}
  </div>;
}
export default EmptyState;
