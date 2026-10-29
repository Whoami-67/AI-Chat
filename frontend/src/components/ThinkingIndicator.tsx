const ThinkingIndicator = () => {
  return (
    <div className="flex justify-start">
      <div className="px-4 py-3">
        <div className="flex space-x-1">
          <div
            className="w-2 h-2 bg-faint rounded-full animate-bounce"
            style={{ animationDelay: "0ms" }}
          ></div>
          <div
            className="w-2 h-2 bg-faint rounded-full animate-bounce"
            style={{ animationDelay: "150ms" }}
          ></div>
          <div
            className="w-2 h-2 bg-faint rounded-full animate-bounce"
            style={{ animationDelay: "300ms" }}
          ></div>
        </div>
      </div>
    </div>
  );
};

export default ThinkingIndicator;
