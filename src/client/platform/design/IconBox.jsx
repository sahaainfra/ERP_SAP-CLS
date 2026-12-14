import Icon from './Icon.jsx';

export default function IconBox({ name, box = 36, size = 20, tint, className = '' }) {
  return <span className={`icon-box ${className}`.trim()} data-box={box} data-tint={tint}>
    <Icon name={name} size={size} />
  </span>;
}
