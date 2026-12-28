import Image, { StaticImageData } from "next/image";

import SeriesList from "@/components/content/SeriesList";
import { TOTAL_LESSONS, TOTAL_SERIES } from "@/data/courseCatalog";

type categoryHeader = {
  icon: string;
  title: string;
  titleDes: string;
};
type categoryProps = {
  icon: string;
  title: string;
  titleDes: string;
  img: StaticImageData;
  des: string;
};

export default function Category({ icon, title, titleDes, img, des }: categoryProps) {
  return (
    <div className="w-full py-6 lg:py-7 px-4 sm:px-6 lg:px-10 bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a]">
      {/* Header */}
      <CategoryHeader icon={icon} title={title} titleDes={titleDes} />

      {/* Body */}
      <div className="w-full grid gap-6 md:gap-10 md:grid-cols-2 py-8 lg:py-10 border-b border-gray-200 dark:border-[#4c566a]">
        <div className="flex flex-col justify-center">
          <p className="text-sm sm:text-base text-gray-700 dark:text-[#d8dee9]">{des}</p>
        </div>
        <div>
          <Image src={img} className="w-full rounded-lg saturate-[.85] dark:brightness-[.8]" alt={title} />
        </div>
      </div>

      {/* Series */}
      <div className="w-full">
        <div className="mt-8 lg:mt-10">
          <h2 className="text-lg font-bold text-gray-900 dark:text-[#eceff4]">JLPT Essentials</h2>
          <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
            Our signature Japanese learning series
          </p>
        </div>

        <SeriesList />
      </div>
    </div>
  );
}

function CategoryHeader({ icon, title, titleDes }: categoryHeader) {
  return (
    <div className="w-full flex flex-col lg:flex-row lg:items-center justify-between">
      <div className="flex items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={icon}
          className="h-12 w-12 sm:h-14 sm:w-14 mr-4 object-contain"
          alt=""
        />
        <div>
          {/* h2: the hub page owns the one h1 (HubLanguageSwitch) */}
          <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">{title}</h2>
          <p className="text-sm text-gray-500 dark:text-[#81a1c1]">{titleDes}</p>
        </div>
      </div>
      <div className="flex items-center gap-8 mt-4 lg:mt-0 lg:ml-8">
        <div className="text-center">
          <p className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">{TOTAL_LESSONS}</p>
          <p className="text-xs text-gray-500 dark:text-[#81a1c1]">Lessons</p>
        </div>
        <div className="text-center">
          <p className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">{TOTAL_SERIES}</p>
          <p className="text-xs text-gray-500 dark:text-[#81a1c1]">Series</p>
        </div>
      </div>
    </div>
  );
}
