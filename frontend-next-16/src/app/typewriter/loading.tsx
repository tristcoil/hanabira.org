export default function Loading() {
  return (
    <div className="flex flex-col items-center justify-center h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="w-14 h-14 border-4 border-[#8B9DFF] dark:border-[#88c0d0] border-t-transparent rounded-full animate-spin" />
      <p className="mt-6 text-base font-medium text-gray-500 dark:text-[#d8dee9]">
        Loading Japanese Typewriter...
      </p>
    </div>
  );
}
