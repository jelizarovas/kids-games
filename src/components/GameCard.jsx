import useHold from "../useHold";

export default function GameCard({ game, embedMode, onLaunch, onManage }) {
  const { progress, handlers } = useHold({ onHold: (event) => onManage(game, event.currentTarget) });
  const Tag = embedMode ? "button" : "a";
  return (
    <Tag
      {...(embedMode ? { type: "button" } : { href: game.url, target: "_blank", rel: "noopener noreferrer" })}
      {...handlers}
      onClick={(event) => {
        if (!handlers.onClick(event)) onLaunch(game, event.currentTarget);
      }}
      aria-label={game.name} aria-haspopup="dialog"
      title={`${game.name}. Hold to hide. Keyboard: hold Shift + Enter.`}
      className="game-card"
    >
      <img src={game.thumbnail} alt={game.name} draggable={false} loading="lazy" decoding="async" />
      {progress > 0 && <span className="card-hold" aria-hidden="true">
        {progress >= 1 ? "Release for options" : "Hold for options"}
        <span style={{ width: `${progress * 100}%` }} />
      </span>}
    </Tag>
  );
}
