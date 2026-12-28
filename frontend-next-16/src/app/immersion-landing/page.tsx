// 'use client';

import Head from 'next/head'

import { ChevronRightIcon } from '@heroicons/react/20/solid'

import Image from 'next/image'
import mainFunctionalityImg from '@public/img/screenshots_immersion/main_functionality.png'
import interactiveSubtitlesImg from '@public/img/screenshots_immersion/interactive_subtitles.png'
import sentenceMiningImg from '@public/img/screenshots_immersion/sentence_mining.png'
import grammarDetectionImg from '@public/img/screenshots_immersion/grammar_detection.png'
import jlptAnalysisImg from '@public/img/screenshots_immersion/jlpt_analysis.png'
import jlptLevelBreakdownImg from '@public/img/screenshots_immersion/jlpt_level_breakdown.png'
import flowAnalyticsGraphImg from '@public/img/screenshots_immersion/flow_analytics_graph.png'
import customLibraryImg from '@public/img/screenshots_immersion/custom_library.png'
import wordCloudImg from '@public/img/screenshots_immersion/word_cloud_horizontal.png'
import wordFrequencyGraphImg from '@public/img/screenshots_immersion/word_frequency_graph.png'



import {
  InboxIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline'




export default function Example() {
  return (
    <div className="bg-white overflow-x-hidden">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Japanese YouTube Immersion | Learn Through Native Content | Hanabira.org</title>
        <meta
          name="description"
          content="Master Japanese through YouTube videos with interactive subtitles, instant translations, JLPT analysis, grammar detection, sentence mining, and comprehensive analytics. Perfect for immersion learning at all levels."
        />
      </Head>

      <main>
        {/* Hero section */}
        <div className="overflow-hidden pt-8 sm:pt-12 lg:relative lg:py-18">
          <div className="mx-auto max-w-md px-1 sm:px-6 sm:max-w-3xl lg:grid lg:max-w-7xl lg:grid-cols-2 lg:gap-24 lg:px-8">
            <div>
              <div className="mt-1">
                <div>
                  <a href="/text-parser?type=youtube" className="inline-flex space-x-4">
                    <span className="rounded bg-rose-50 px-2.5 py-1 text-sm font-semibold text-rose-800">
                      What&#39;s new
                    </span>
                    <span className="inline-flex items-center space-x-1 text-sm font-medium text-rose-800">
                      <span>YouTube Immersion Reader - Now Live</span>
                      <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </a>
                </div>

                <div className="mt-6 sm:max-w-xl">
                  <h1 className="text-xl font-bold tracking-tight text-gray-900 sm:text-xl">Hanabira.org</h1>
                  <h1 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-5xl">
                    YouTube Immersion Reader
                  </h1>

                  <h2 className="hidden md:block text-xl mt-5 font-bold tracking-tight text-gray-500 sm:text-xl">
                    本物の日本語で学ぶ。
                  </h2>

                  <p className="mt-6 text-xl text-gray-500">Learn Japanese through YouTube videos.</p>

                  <p className="mt-6 text-sm text-gray-500">
                    Transform any Japanese YouTube video into an interactive learning experience. JLPT analysis, grammar detection, sentence mining, and progress tracking.
                    Perfect for immersion learners at all levels.
                  </p>
                </div>

                <div className="mt-6">
                  <div className="inline-flex items-center divide-x divide-gray-300">
                    <div className="min-w-0 flex-1 py-1 pl-5 text-sm text-gray-500 sm:py-3">
                      <span className="font-semibold text-gray-900">Features:</span>
                      <ul className="list-disc pl-5 mt-2 space-y-2">
                        <li>
                          <span className="font-bold text-slate-700">Interactive Subtitles</span> - Click any word for instant dictionary lookups and translations.
                        </li>
                        <li>
                          <span className="font-semibold text-gray-800">JLPT Level Analysis</span> - Automatically analyze video content by JLPT levels (N5-N1).
                        </li>
                        <li>
                          <span className="font-semibold text-gray-800">Grammar Detection</span> - Identify and learn grammar patterns in natural speech.
                        </li>
                        <li>
                          <span className="font-semibold text-gray-800">Sentence Mining</span> - Extract and save sentences for SRS flashcard creation.
                        </li>
                        <li>
                          <span className="font-semibold text-gray-800">Comprehension Tracking</span> - Monitor your understanding percentage for each video.
                        </li>
                        <li>
                          <span className="font-medium text-gray-700">Learning Analytics</span> - Detailed insights into vocabulary acquisition and progress.
                        </li>
                        <li className="hidden md:list-item">
                          <span className="font-medium text-gray-700">Custom Library</span>
                          <em> (organize)</em> - Build personalized playlists for different learning goals.
                        </li>
                        <li className="hidden md:list-item">
                          <span className="font-medium text-gray-700">Subtitle Looping</span>
                          <em> (practice)</em> - Loop and replay segments for intensive training.
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>

                {/* <br />
                <br />
                <br />
                <br />
                <br />
                <br />
                <br /> */}

                <div className="mt-6">
                  <div className="md:max-w-xl md:p-1">
                    {/* <p className="mt-4 font-bold text-lg text-gray-600">Quick Start - Try It Now</p> */}
                    {/* <p className="mt-3 text-sm text-gray-500">
                      Simply paste any Japanese YouTube video URL into our reader and start learning immediately. 
                      No installation or setup required.
                    </p> */}
                    <div className="mt-4">
                      <a
                        href="/text-parser?type=youtube&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DJ7BXhKSqH6o&lang=ja"
                        className="inline-flex rounded-md border border-transparent bg-rose-500 px-6 py-3 text-base font-medium text-white shadow hover:bg-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2"
                      >
                        Try YouTube Immersion Reader
                      </a>
                    </div>
                  </div>

                  <div className="mt-6 sm:flex sm:items-center sm:justify-between sm:max-w-xl">
                    <div className="flex justify-between sm:space-x-16 flex-col sm:flex-row space-x-0">
                      <div>
                        <p className="mt-6 text-xl text-gray-500">Join the Hanabira community.</p>
                        <p className="mt-1 text-xs text-gray-500">Public Alpha feedback welcome</p>
                      </div>

                      <div className="mt-4 sm:mt-0 flex sm:items-right justify-right space-x-3">
                        <a
                          href="https://discord.com/invite/afefVyfAkH"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:opacity-80 transition-opacity duration-200"
                          aria-label="Join Hanabira on Discord"
                          title="Join Hanabira on Discord"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="48"
                            height="48"
                            fill="#5865F2"
                            viewBox="0 0 16 16"
                          >
                            <path d="M13.545 2.907a13.2 13.2 0 0 0-3.257-1.011.05.05 0 0 0-.052.025c-.141.25-.297.577-.406.833a12.2 12.2 0 0 0-3.658 0 8 8 0 0 0-.412-.833.05.05 0 0 0-.052-.025c-1.125.194-2.22.534-3.257 1.011a.04.04 0 0 0-.021.018C.356 6.024-.213 9.047.066 12.032q.003.022.021.037a13.3 13.3 0 0 0 3.995 2.02.05.05 0 0 0 .056-.019q.463-.63.818-1.329a.05.05 0 0 0-.01-.059l-.018-.011a9 9 0 0 1-1.248-.595.05.05 0 0 1-.02-.066l.015-.019q.127-.095.248-.195a.05.05 0 0 1 .051-.007c2.619 1.196 5.454 1.196 8.041 0a.05.05 0 0 1 .053.007q.121.1.248.195a.05.05 0 0 1-.004.085 8 8 0 0 1-1.249.594.05.05 0 0 0-.03.03.05.05 0 0 0 .003.041c.24.465.515.909.817 1.329a.05.05 0 0 0 .056.019 13.2 13.2 0 0 0 4.001-2.02.05.05 0 0 0 .021-.037c.334-3.451-.559-6.449-2.366-9.106a.03.03 0 0 0-.02-.019m-8.198 7.307c-.789 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.45.73 1.438 1.613 0 .888-.637 1.612-1.438 1.612m5.316 0c-.788 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.451.73 1.438 1.613 0 .888-.631 1.612-1.438 1.612" />
                          </svg>
                        </a>
                        <a
                          href="https://www.reddit.com/r/hanabira/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:opacity-80 transition-opacity duration-200"
                          aria-label="Visit r/hanabira on Reddit"
                          title="Visit r/hanabira on Reddit"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="48"
                            height="48"
                            fill="#FF4500"
                            viewBox="0 0 16 16"
                          >
                            <path d="M6.167 8a.83.83 0 0 0-.83.83c0 .459.372.84.83.831a.831.831 0 0 0 0-1.661m1.843 3.647c.315 0 1.403-.038 1.976-.611a.23.23 0 0 0 0-.306.213.213 0 0 0-.306 0c-.353.363-1.126.487-1.67.487-.545 0-1.308-.124-1.671-.487a.213.213 0 0 0-.306 0 .213.213 0 0 0 0 .306c.564.563 1.652.61 1.977.61zm.992-2.807c0 .458.373.83.831.83s.83-.381.83-.83a.831.831 0 0 0-1.66 0z" />
                            <path d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0m-3.828-1.165c-.315 0-.602.124-.812.325-.801-.573-1.9-.945-3.121-.993l.534-2.501 1.738.372a.83.83 0 1 0 .83-.869.83.83 0 0 0-.744.468l-1.938-.41a.2.2 0 0 0-.153.028.2.2 0 0 0-.086.134l-.592 2.788c-1.24.038-2.358.41-3.17.992-.21-.2-.496-.324-.81-.324a1.163 1.163 0 0 0-.478 2.224q-.03.17-.029.353c0 1.795 2.091 3.256 4.669 3.256s4.668-1.451 4.668-3.256c0-.114-.01-.238-.029-.353.401-.181.688-.592.688-1.069 0-.65-.525-1.165-1.165-1.165" />
                          </svg>
                        </a>
                        <a
                          href="https://github.com/tristcoil/hanabira.org_manga_reader"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:opacity-80 transition-opacity duration-200"
                          aria-label="View Mokuro Reader on GitHub"
                          title="View Mokuro Reader on GitHub"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="48"
                            height="48"
                            fill="currentColor"
                            className="bi bi-github"
                            viewBox="0 0 16 16"
                          >
                            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8" />
                          </svg>
                        </a>
                      </div>




                    </div>
                  </div>
                </div>







              </div>
            </div>
          </div>

          {/* top right image custom */}
          <div className="sm:mx-auto sm:max-w-3xl sm:px-6">
            <div className="py-12 sm:relative sm:mt-12 sm:py-16 lg:absolute lg:inset-y-0 lg:right-0 lg:w-1/2">
              <div className="hidden sm:block">
                <div className="absolute inset-y-0 left-1/2 w-screen rounded-l-3xl bg-gray-50 lg:left-80 lg:right-0 lg:w-full" />
                <svg
                  className="absolute right-1/2 top-8 lg:-mr-3 lg:left-0 lg:m-0"
                  width={404}
                  height={392}
                  fill="none"
                  viewBox="0 0 404 392"
                >
                  <defs>
                    <pattern
                      id="837c3e70-6c3a-44e6-8854-cc48c737b659"
                      x={0}
                      y={0}
                      width={20}
                      height={20}
                      patternUnits="userSpaceOnUse"
                    >
                      <rect x={0} y={0} width={4} height={4} className="text-gray-200" fill="currentColor" />
                    </pattern>
                  </defs>
                  <rect width={404} height={392} fill="url(#837c3e70-6c3a-44e6-8854-cc48c737b659)" />
                </svg>
              </div>
              <div className="relative lg:-mr-40 pl-6 sm:mx-auto sm:max-w-3xl sm:px-0 lg:h-full lg:max-w-none lg:pl-12">
                <Image
                  alt="YouTube Immersion Reader with interactive subtitles and analysis"
                  className="transform transition duration-300 ease-in-out hover:scale-105 w-full rounded-md shadow-xl ring-1 ring-black ring-opacity-5 lg:h-full lg:w-auto lg:max-w-none"
                  src={mainFunctionalityImg}
                  loading="lazy"
                />
                <div className="mt-3 text-center text-sm text-gray-600">
                  Source: <a 
                    href="https://www.youtube.com/@the_bitesize_japanese_podcast" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="text-indigo-600 hover:text-indigo-800 underline"
                  >
                    Bite Size Japanese
                  </a> YouTube channel
                </div>
              </div>
            </div>
          </div>

          {/* --------------- */}

          {/* --------------- */}
        </div>

        {/* Screenshots Showcase Section */}
        <div className="bg-gray-50 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="mx-auto max-w-2xl lg:text-center">
              <h2 className="text-base font-semibold leading-7 text-rose-600">Screenshots</h2>
              <p className="mt-2 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                See the YouTube Immersion Reader in Action
              </p>
              <p className="mt-6 text-lg leading-8 text-gray-600">
                Transform any Japanese YouTube video into an interactive learning experience with powerful features designed for language immersion.
              </p>
            </div>

            <div className="mx-auto mt-16 grid max-w-2xl grid-cols-1 gap-8 lg:max-w-none lg:grid-cols-2">
              {/* Main Functionality */}
              <div className="flex flex-col overflow-hidden rounded-xl shadow-lg ring-1 ring-gray-200">
                <div className="relative h-64 bg-gray-100 overflow-hidden">
                  <Image
                    src={interactiveSubtitlesImg}
                    alt="Interactive subtitles with dictionary lookups"
                    className="object-cover w-full h-full object-bottom"
                  />
                </div>
                <div className="p-6 bg-white">
                  <h3 className="text-lg font-semibold text-gray-900">Interactive Subtitles</h3>
                  <p className="mt-2 text-sm text-gray-600">
                    Click any word for instant definitions, translations, and grammar explanations while watching
                  </p>
                </div>
              </div>

              {/* Custom Library */}
              <div className="flex flex-col overflow-hidden rounded-xl shadow-lg ring-1 ring-gray-200">
                <div className="relative h-64 bg-gray-100">
                  <Image
                    src={customLibraryImg}
                    alt="Personal video library organization"
                    className="object-cover w-full h-full"
                  />
                </div>
                <div className="p-6 bg-white">
                  <h3 className="text-lg font-semibold text-gray-900">Custom Library</h3>
                  <p className="mt-2 text-sm text-gray-600">
                    Save and organize your favorite videos with categories and progress tracking
                  </p>
                </div>
              </div>

              {/* JLPT Analysis */}
              <div className="flex flex-col overflow-hidden rounded-xl shadow-lg ring-1 ring-gray-200">
                <div className="relative h-64 bg-gray-100">
                  <Image
                    src={jlptAnalysisImg}
                    alt="JLPT level analysis of video content"
                    className="object-cover w-full h-full"
                  />
                </div>
                <div className="p-6 bg-white">
                  <h3 className="text-lg font-semibold text-gray-900">JLPT Analysis</h3>
                  <p className="mt-2 text-sm text-gray-600">
                    Automatically analyze videos by JLPT level to find content matching your proficiency
                  </p>
                </div>
              </div>

              {/* Grammar Detection */}
              <div className="flex flex-col overflow-hidden rounded-xl shadow-lg ring-1 ring-gray-200">
                <div className="relative h-64 bg-gray-100">
                  <Image
                    src={grammarDetectionImg}
                    alt="Grammar pattern detection and explanations"
                    className="object-cover w-full h-full"
                  />
                </div>
                <div className="p-6 bg-white">
                  <h3 className="text-lg font-semibold text-gray-900">Grammar Detection</h3>
                  <p className="mt-2 text-sm text-gray-600">
                    Identify and learn grammar patterns as they appear in natural speech
                  </p>
                </div>
              </div>

              {/* Vocabulary Word Cloud - spans 2 columns on large screens */}
              <div className="flex flex-col overflow-hidden rounded-xl shadow-lg ring-1 ring-gray-200 lg:col-span-2">
                <div className="relative h-80 bg-gray-100">
                  <Image
                    src={wordCloudImg}
                    alt="Interactive word cloud showing vocabulary distribution and frequency"
                    className="object-contain w-full h-full"
                  />
                </div>
                <div className="p-6 bg-white">
                  <h3 className="text-lg font-semibold text-gray-900">Vocabulary Overview</h3>
                  <p className="mt-2 text-sm text-gray-600">
                    Visualize the most frequent words in videos with interactive word clouds. See at a glance which vocabulary appears most often to guide your learning focus.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative isolate overflow-hidden bg-white px-6 py-24 sm:py-32 lg:overflow-visible lg:px-0">
          <div className="absolute inset-0 -z-10 overflow-hidden">
            <svg
              aria-hidden="true"
              className="absolute left-[max(50%,25rem)] top-0 h-[64rem] w-[128rem] -translate-x-1/2 stroke-gray-200 [mask-image:radial-gradient(64rem_64rem_at_top,white,transparent)]"
            >
              <defs>
                <pattern
                  x="50%"
                  y={-1}
                  id="e813992c-7d03-4cc4-a2bd-151760b470a0"
                  width={200}
                  height={200}
                  patternUnits="userSpaceOnUse"
                >
                  <path d="M100 200V.5M.5 .5H200" fill="none" />
                </pattern>
              </defs>
              <svg x="50%" y={-1} className="overflow-visible fill-gray-50">
                <path
                  d="M-100.5 0h201v201h-201Z M699.5 0h201v201h-201Z M499.5 400h201v201h-201Z M-300.5 600h201v201h-201Z"
                  strokeWidth={0}
                />
              </svg>
              <rect fill="url(#e813992c-7d03-4cc4-a2bd-151760b470a0)" width="100%" height="100%" strokeWidth={0} />
            </svg>
          </div>

          {/* --- */}

          {/* <br></br>
          <br></br>
          <br></br> */}
        </div>

        {/*  */}

        {/* Alternating Feature Sections */}
        <div className="relative overflow-hidden pb-32 pt-16">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-gray-100" />
          <div className="relative">
            <div className="lg:mx-auto lg:grid lg:max-w-7xl lg:grid-flow-col-dense lg:grid-cols-2 lg:gap-24 lg:px-8">
              <div className="mx-auto max-w-xl px-6 lg:mx-0 lg:max-w-none lg:px-0 lg:py-16">
                <div>
                  <div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gradient-to-r from-purple-600 to-indigo-600">
                      <InboxIcon className="h-6 w-6 text-white" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-6">
                    <h2 className="text-3xl font-bold tracking-tight text-gray-900">JLPT Level Analysis & Progress Tracking</h2>
                    <p className="mt-4 text-lg text-gray-500">
                      See instant JLPT level breakdowns for every video. The platform analyzes vocabulary and grammar patterns to show you content difficulty across N5-N1 levels, helping you find videos that match your proficiency.
                    </p>

                    <p className="mt-4 text-lg text-gray-500">
                      Track your comprehension over time with detailed analytics. Visualize your progress across JLPT levels, identify challenging grammar patterns, and watch your understanding improve with each session.
                    </p>

                    <p className="mt-4 text-lg text-gray-500">
                      Perfect for learners at any level, from beginners focusing on N5 basics to advanced students tackling N1 content. Find videos that challenge you without overwhelming you.
                    </p>

                    <div className="mt-6">
                      <a
                        href="/text-parser?type=youtube"
                        className="inline-flex rounded-md border border-transparent bg-gradient-to-r from-purple-600 to-indigo-600 bg-origin-border px-4 py-2 text-base font-medium text-white shadow-sm hover:from-purple-700 hover:to-indigo-700"
                      >
                        Explore JLPT Analysis
                      </a>
                    </div>
                  </div>
                </div>
                <div className="mt-8 border-t border-gray-200 pt-6">
                  <blockquote>
                    <div>
                      <p className="text-base text-gray-500">JLPT analysis is automatic. Every video gets analyzed so you can choose content that matches your learning goals.</p>
                    </div>
                    <footer className="mt-3">
                      <div className="flex items-center space-x-3"></div>
                    </footer>
                  </blockquote>
                </div>
              </div>
              <div className="mt-12 sm:mt-16 lg:mt-0">
                <div className="lg:-mr-48 pl-6 md:-mr-16 lg:relative lg:m-0 lg:h-full lg:px-0">
                  <Image
                    className="transform transition duration-300 ease-in-out hover:scale-105 w-full rounded-xl shadow-xl ring-1 ring-black ring-opacity-5 lg:absolute lg:left-0 lg:h-full lg:w-auto lg:max-w-none"
                    src={jlptLevelBreakdownImg}
                    alt="JLPT level breakdown showing N5 to N1 content distribution"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/*  */}

        {/*  */}

        {/* Alternating Feature Sections */}
        <div className="relative overflow-hidden pb-32 pt-16">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-gray-100" />
          <div className="relative">
            <div className="lg:mx-auto lg:grid lg:max-w-7xl lg:grid-flow-col-dense lg:grid-cols-2 lg:gap-24 lg:px-8">
              <div className="mx-auto max-w-xl px-6 lg:mx-0 lg:max-w-none lg:px-0 lg:py-16">
                <div>
                  <div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gradient-to-r from-purple-600 to-indigo-600">
                      <InboxIcon className="h-6 w-6 text-white" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-6">
                    <section className="py-8">
                      <div className="container mx-auto px-4">
                        <h1 className="text-4xl font-bold tracking-tight text-gray-900">Interactive Subtitles with Dictionary Lookups</h1>
                        <p className="mt-4 text-lg text-gray-700">Click any word in the subtitles for instant dictionary definitions, grammar explanations, and pronunciation.</p>

                        <p className="mt-4 text-lg text-gray-700">What you can expect:</p>
                        <ul className="mt-4 space-y-2 text-lg text-gray-700 list-disc list-inside">
                          <li>
                            <strong>Rich dictionary entries:</strong> Multiple definitions, usage examples, and JLPT levels.
                          </li>
                          <li>
                            <strong>Grammar detection:</strong> Automatic analysis of particles, conjugations, and sentence patterns.
                          </li>
                          <li>
                            <strong>Furigana support:</strong> Toggle readings above kanji for better comprehension.
                          </li>
                          <li>
                            <strong>Timestamp navigation:</strong> Jump to any subtitle in the video timeline.
                          </li>
                        </ul>
                        <p className="mt-4 text-lg text-gray-700">Built for immersion learning with natural Japanese from real content creators.</p>
                      </div>
                    </section>

                    <div className="mt-6">
                      <a
                        href="/text-parser?type=youtube"
                        className="inline-flex rounded-md border border-transparent bg-gradient-to-r from-purple-600 to-indigo-600 bg-origin-border px-4 py-2 text-base font-medium text-white shadow-sm hover:from-purple-700 hover:to-indigo-700"
                      >
                        Try Interactive Subtitles
                      </a>
                    </div>
                  </div>
                </div>
                <div className="mt-8 border-t border-gray-200 pt-6">
                  <blockquote>
                    <div>
                      <p className="text-base text-gray-500">Every subtitle is fully interactive. Learn vocabulary and grammar in context without leaving the video.</p>
                    </div>
                    <footer className="mt-3">
                      <div className="flex items-center space-x-3"></div>
                    </footer>
                  </blockquote>
                </div>
              </div>
              <div className="mt-12 sm:mt-16 lg:mt-0">
                <div className="lg:-mr-48 pl-6 md:-mr-16 lg:relative lg:m-0 lg:h-full lg:px-0">
                  <Image
                    className="transform transition duration-300 ease-in-out hover:scale-105 w-full rounded-xl shadow-xl ring-1 ring-black ring-opacity-5 lg:absolute lg:left-0 lg:h-full lg:w-auto lg:max-w-none"
                    src={interactiveSubtitlesImg}
                    alt="Interactive subtitles with dictionary lookups and translations"
                  />
                </div>
                <div className="mt-3 text-center text-sm text-gray-600 pl-6 md:-mr-16 lg:pl-12">
                  Source: <a 
                    href="https://www.youtube.com/@CielAbutton" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="text-indigo-600 hover:text-indigo-800 underline"
                  >
                    CielA
                  </a> YouTube channel
                </div>
              </div>
            </div>
          </div>
        </div>

        {/*  */}

        {/* Alternating Feature Sections */}
        <div className="relative overflow-hidden pb-32 pt-16">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-gray-100" />
          <div className="relative">
            <div className="lg:mx-auto lg:grid lg:max-w-7xl lg:grid-flow-col-dense lg:grid-cols-2 lg:gap-24 lg:px-8">
              <div className="mx-auto max-w-xl px-6 lg:mx-0 lg:max-w-none lg:px-0 lg:py-16">
                <div>
                  <div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gradient-to-r from-purple-600 to-indigo-600">
                      <InboxIcon className="h-6 w-6 text-white" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-6">
                    <section className="py-8">
                      <div className="container mx-auto px-4">
                        <h1 className="text-4xl font-bold tracking-tight text-gray-900">Sentence Mining from Authentic Content</h1>
                        <p className="mt-4 text-lg text-gray-700">Extract sentences directly from videos with full context for your flashcard deck.</p>
                        <p className="mt-4 text-lg text-gray-700">Mine includes the sentence, translation, timestamp, and video context, everything you need for effective SRS study.</p>
                        <ul className="mt-4 space-y-2 text-lg text-gray-700 list-disc list-inside">
                          <li>
                            <strong>One-click capture:</strong> Save any sentence with video timestamp and context.
                          </li>
                          <li>
                            <strong>Full context preserved:</strong> Keep grammar explanations and dictionary entries attached.
                          </li>
                          <li>
                            <strong>Authentic examples:</strong> Learn from real conversations and natural speech patterns.
                          </li>
                          <li>
                            <strong>Export to Anki:</strong> Compatible with popular SRS systems for continued learning.
                          </li>
                        </ul>
                      </div>
                    </section>

                    <div className="mt-6">
                      <a
                        href="/text-parser?type=youtube"
                        className="inline-flex rounded-md border border-transparent bg-gradient-to-r from-purple-600 to-indigo-600 bg-origin-border px-4 py-2 text-base font-medium text-white shadow-sm hover:from-purple-700 hover:to-indigo-700"
                      >
                        Start Sentence Mining
                      </a>
                    </div>
                  </div>
                </div>
                <div className="mt-8 border-t border-gray-200 pt-6">
                  <blockquote>
                    <div>
                      <p className="text-base text-gray-500">Your mined sentences are yours to keep. Export, back up, and use with any SRS system.</p>
                    </div>
                    <footer className="mt-3">
                      <div className="flex items-center space-x-3"></div>
                    </footer>
                  </blockquote>
                </div>
              </div>
              <div className="mt-12 sm:mt-16 lg:mt-0">
                <div className="lg:-mr-48 pl-6 md:-mr-16 lg:relative lg:m-0 lg:h-full lg:px-0">
                  <Image
                    className="transform transition duration-300 ease-in-out hover:scale-105 w-full rounded-xl shadow-xl ring-1 ring-black ring-opacity-5 lg:absolute lg:left-0 lg:h-full lg:w-auto lg:max-w-none"
                    src={sentenceMiningImg}
                    alt="Sentence mining interface with context preservation"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Alternating Feature Sections */}
        <div className="relative overflow-hidden pb-32 pt-16">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-gray-100" />
          <div className="relative">
            <div className="lg:mx-auto lg:grid lg:max-w-7xl lg:grid-flow-col-dense lg:grid-cols-2 lg:gap-24 lg:px-8">
              <div className="mx-auto max-w-xl px-6 lg:mx-0 lg:max-w-none lg:px-0 lg:py-16">
                <div>
                  <div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gradient-to-r from-purple-600 to-indigo-600">
                      <InboxIcon className="h-6 w-6 text-white" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-6">
                    <h2 className="text-3xl font-bold tracking-tight text-gray-900">Learning Analytics & Comprehension Tracking</h2>
                    <p className="mt-4 text-lg text-gray-500">Track your progress with detailed analytics that show how your comprehension improves over time. Visualize your journey through interactive graphs and comprehensive metrics.</p>
                    <div className="mt-6">
                      <a
                        href="/text-parser?type=youtube"
                        className="inline-flex rounded-md border border-transparent bg-gradient-to-r from-purple-600 to-indigo-600 bg-origin-border px-4 py-2 text-base font-medium text-white shadow-sm hover:from-purple-700 hover:to-indigo-700"
                      >
                        View Your Analytics
                      </a>
                    </div>
                  </div>
                </div>
                <div className="mt-8 border-t border-gray-200 pt-6">
                  <blockquote>
                    <div>
                      <p className="text-base text-gray-500">
                        &ldquo;Monitor your comprehension scores, JLPT level distribution, and grammar pattern mastery with visual analytics that motivate consistent practice.&rdquo;
                      </p>
                    </div>
                    <footer className="mt-3">
                      <div className="flex items-center space-x-3">
                        <div className="flex-shrink-0">
                          {/* <img
                            className="h-6 w-6 rounded-full"
                            src="https://images.unsplash.com/photo-1509783236416-c9ad59bae472?ixlib=rb-=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=8&w=1024&h=1024&q=80"
                            alt=""
                          /> */}
                        </div>
                        {/* <div className="text-base font-medium text-gray-700">
                          placeholder, placeholder
                        </div> */}
                      </div>
                    </footer>
                  </blockquote>
                </div>
              </div>
              <div className="mt-12 sm:mt-16 lg:mt-0">
                <div className="lg:-mr-48 pl-6 md:-mr-16 lg:relative lg:m-0 lg:h-full lg:px-0">
                  <Image
                    className="transform transition duration-300 ease-in-out hover:scale-105 w-full rounded-xl shadow-xl ring-1 ring-black ring-opacity-5 lg:absolute lg:left-0 lg:h-full lg:w-auto lg:max-w-none"
                    src={flowAnalyticsGraphImg}
                    alt="Learning analytics showing progress over time"
                    loading="lazy"
                  />
                </div>
              </div>
            </div>
          </div>
          <div className="mt-24">
            <div className="lg:mx-auto lg:grid lg:max-w-7xl lg:grid-flow-col-dense lg:grid-cols-2 lg:gap-24 lg:px-8">
              <div className="mx-auto max-w-xl px-6 lg:col-start-2 lg:mx-0 lg:max-w-none lg:px-0 lg:py-32">
                <div>
                  <div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gradient-to-r from-purple-600 to-indigo-600">
                      <SparklesIcon className="h-6 w-6 text-white" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-6">
                    <h2 className="text-3xl font-bold tracking-tight text-gray-900">Custom Video Library & Organization</h2>
                    <p className="mt-4 text-lg text-gray-500">Build your personal library of YouTube videos. Organize content by category, track what you&apos;ve watched, and save videos that match your learning level. Your library syncs across devices so you can pick up where you left off.</p>
                    <div className="mt-6">
                      <a
                        href="/text-parser?type=youtube"
                        className="inline-flex rounded-md border border-transparent bg-gradient-to-r from-purple-600 to-indigo-600 bg-origin-border px-4 py-2 text-base font-medium text-white shadow-sm hover:from-purple-700 hover:to-indigo-700"
                      >
                        Manage Your Library
                      </a>
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-12 sm:mt-16 lg:col-start-1 lg:mt-0">
                <div className="pr-6 md:-ml-16 lg:-ml-48 lg:relative lg:m-0 lg:h-full lg:px-0">
                  <Image
                    className=" transform transition duration-300 ease-in-out hover:scale-105 w-full rounded-xl shadow-xl ring-1 ring-black ring-opacity-5 lg:absolute lg:right-0 lg:h-full lg:w-auto lg:max-w-none"
                    src={customLibraryImg}
                    alt="Custom video library with categories and progress tracking"
                    loading="lazy"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>



















        {/* Alternating Feature Sections */}
        <div className="relative overflow-hidden pb-32 pt-16">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-gray-100" />
          <div className="relative">
            <div className="lg:mx-auto lg:grid lg:max-w-7xl lg:grid-flow-col-dense lg:grid-cols-2 lg:gap-24 lg:px-8">
              <div className="mx-auto max-w-xl px-6 lg:mx-0 lg:max-w-none lg:px-0 lg:py-16">
                <div>
                  <div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gradient-to-r from-purple-600 to-indigo-600">
                      <InboxIcon className="h-6 w-6 text-white" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-6">
                    <h2 className="text-3xl font-bold tracking-tight text-gray-900">Image-backed flashcards, built-in SRS</h2>
                    <p className="mt-4 text-lg text-gray-500">Create beautiful flashcards that include the source
                      panel, sentence, and key vocab. Review with our SRS or export to your preferred tools. Designed
                      for immersion workflows, not busywork.</p>
                    <div className="mt-6">
                      <a
                        href="/japanese/flashcards"
                        className="inline-flex rounded-md border border-transparent bg-gradient-to-r from-purple-600 to-indigo-600 bg-origin-border px-4 py-2 text-base font-medium text-white shadow-sm hover:from-purple-700 hover:to-indigo-700"
                      >
                        Create cards
                      </a>
                    </div>
                  </div>
                </div>
                <div className="mt-8 border-t border-gray-200 pt-6">
                  <blockquote>
                    <div>
                      <p className="text-base text-gray-500">“Turn panels into memorable cards and retain what you read  fast.”</p>
                    </div>
                    <footer className="mt-3">
                      <div className="flex items-center space-x-3">
                        <div className="flex-shrink-0"></div>
                      </div>
                    </footer>
                  </blockquote>
                </div>
              </div>
              <div className="mt-12 sm:mt-16 lg:mt-0">
                <div className="lg:-mr-48 pl-6 md:-mr-16 lg:relative lg:m-0 lg:h-full lg:px-0">
                  <Image
                    className="transform transition duration-300 ease-in-out hover:scale-105 w-full rounded-xl shadow-xl ring-1 ring-black ring-opacity-5 lg:absolute lg:left-0 lg:h-full lg:w-auto lg:max-w-none"
                    src={sentenceMiningImg}
                    alt="Sentence mining and flashcard creation with context"
                  />
                </div>
              </div>
            </div>
          </div>
          <div className="mt-24">
            <div className="lg:mx-auto lg:grid lg:max-w-7xl lg:grid-flow-col-dense lg:grid-cols-2 lg:gap-24 lg:px-8">
              <div className="mx-auto max-w-xl px-6 lg:col-start-2 lg:mx-0 lg:max-w-none lg:px-0 lg:py-32">
                <div>
                  <div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gradient-to-r from-purple-600 to-indigo-600">
                      <SparklesIcon className="h-6 w-6 text-white" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-6">
                    <h2 className="text-3xl font-bold tracking-tight text-gray-900">Subtitle Looping & Replay Controls</h2>
                    <p className="mt-4 text-lg text-gray-500">Master difficult segments with subtitle looping. Replay individual subtitles or segments repeatedly until you understand them perfectly. Control playback speed, navigate timestamps, and focus on challenging sections without manual rewinding.</p>
                    <div className="mt-6">
                      <a
                        href="/text-parser?type=youtube"
                        className="inline-flex rounded-md border border-transparent bg-gradient-to-r from-purple-600 to-indigo-600 bg-origin-border px-4 py-2 text-base font-medium text-white shadow-sm hover:from-purple-700 hover:to-indigo-700"
                      >
                        Try Looping Feature
                      </a>
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-12 sm:mt-16 lg:col-start-1 lg:mt-0">
                <div className="pr-6 md:-ml-16 lg:-ml-48 lg:relative lg:m-0 lg:h-full lg:px-0">
                  <Image
                    className="transform transition duration-300 ease-in-out hover:scale-105 w-full rounded-xl shadow-xl ring-1 ring-black ring-opacity-5 lg:absolute lg:right-0 lg:h-full lg:w-auto lg:max-w-none"
                    src={interactiveSubtitlesImg}
                    alt="Interactive subtitles with looping and replay controls"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ---------------------------------------------------------------------------------------------------------- */}






















<div className="relative overflow-hidden pb-32 pt-16">
  <div aria-hidden="true" className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-gray-100" />




  <div className="relative">
    <div className="lg:mx-auto lg:grid lg:max-w-7xl lg:grid-flow-col-dense lg:grid-cols-2 lg:gap-24 lg:px-8">

      <div className="mx-auto max-w-xl px-6 lg:mx-0 lg:max-w-none lg:px-0 lg:py-16">
        <div>
          <div>
            <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gradient-to-r from-purple-600 to-indigo-600">
              <InboxIcon className="h-6 w-6 text-white" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-6 bg-gray-50 p-6 rounded-lg">
            <h2 className="text-3xl font-bold tracking-tight text-gray-900">Word Frequency Timeline Analysis</h2>

            <p className="mt-4 text-lg font-medium text-gray-700">
              Master Japanese vocabulary through data-driven frequency analysis. See which words matter most and when they appear:
            </p>

            <ul className="mt-4 list-disc list-inside space-y-3 text-gray-600">
              <li>
                <strong>Top 20 Word Distribution</strong>: Visualize the most frequent vocabulary in any video with color-coded timeline bars showing exactly when each word appears throughout the content.
              </li>
              <li>
                <strong>Percentage Coverage Metrics</strong>: Track how often key words appear with precise percentages (39%-100%), helping you prioritize high-frequency vocabulary for faster comprehension gains.
              </li>
              <li>
                <strong>Time-Segmented Frequency Bars</strong>: See word usage distributed across the entire video timeline with individual occurrence counts per segment, revealing vocabulary patterns and emphasis.
              </li>
              <li>
                <strong>Clickable Word Highlighting</strong>: Jump directly to any word&apos;s appearances in the transcript with interactive highlighting that connects frequency data to actual usage context.
              </li>
              <li>
                Perfect for <strong>immersive Japanese learning</strong> from authentic visual contentturn any Japanese image into a learning opportunity.
              </li>
            </ul>







          </div>
        </div>

        <div className="mt-8 border-t border-gray-200 pt-6">
          <blockquote>
            <p className="text-base italic text-gray-500">
              &quot;See exactly which vocabulary matters most. Track word frequency patterns across time and focus on the words that appear most often in authentic Japanese content.&quot;
            </p>
          </blockquote>
        </div>
      </div>

      <div className="mt-12 sm:mt-16 lg:mt-0">
        <div className="lg:-mr-48 pl-6 md:-mr-16 lg:relative lg:m-0 lg:h-full lg:px-0">
          <Image
            className="transform transition duration-300 ease-in-out hover:scale-105 w-full rounded-xl shadow-xl ring-1 ring-black ring-opacity-5 lg:absolute lg:left-0 lg:h-full lg:w-auto lg:max-w-none"
            src={wordFrequencyGraphImg}
            alt="Word frequency distribution analysis over video timeline"
          />
        </div>
      </div>













    </div>
  </div>









































        </div>

        {/* Full-width content section without image - Final CTA */}
        <div className="relative mt-20 bg-gradient-to-b from-gray-50 to-white py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="mx-auto max-w-4xl text-center">
              <div className="relative">
                <svg
                  className="absolute left-1/2 -top-4 h-10 w-10 -translate-x-1/2 transform text-rose-300/60"
                  fill="currentColor"
                  viewBox="0 0 32 32"
                  aria-hidden="true"
                >
                  <path d="M9.352 4C4.456 7.456 1 13.12 1 19.36c0 5.088 3.072 8.064 6.624 8.064 3.36 0 5.856-2.688 5.856-5.856 0-3.168-2.208-5.472-5.088-5.472-.576 0-1.344.096-1.536.192.48-3.264 3.552-7.104 6.624-9.024L9.352 4zm16.512 0c-4.8 3.456-8.256 9.12-8.256 15.36 0 5.088 3.072 8.064 6.624 8.064 3.264 0 5.856-2.688 5.856-5.856 0-3.168-2.304-5.472-5.184-5.472-.576 0-1.248.096-1.44.192.48-3.264 3.456-7.104 6.528-9.024L25.864 4z" />
                </svg>
                <blockquote className="mt-8 text-2xl font-medium leading-8 text-gray-900 sm:text-3xl sm:leading-9">
                  Learn Japanese through authentic YouTube content, immersive, interactive, and tailored to your level.
                </blockquote>
                <p className="mt-4 text-base font-semibold text-rose-600">Hanabira YouTube Immersion Reader</p>
              </div>
            </div>

            <div className="mx-auto mt-16 max-w-3xl">
              <div className="text-center mb-8">
                <h2 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                  Learn Japanese through authentic YouTube videos
                </h2>
                <div className="mt-8">
                  <a
                    href="/text-parser?type=youtube"
                    className="inline-flex rounded-md border border-transparent bg-gradient-to-r from-purple-600 to-indigo-600 bg-origin-border px-6 py-3 text-base font-medium text-white shadow-sm hover:from-purple-700 hover:to-indigo-700 transition-all"
                  >
                    Try It Now
                  </a>
                </div>
              </div>

              <div className="mt-12 space-y-8">
                <div className="rounded-2xl bg-white p-8 shadow-lg ring-1 ring-gray-200">
                  <p className="text-lg leading-8 text-gray-700">
                    Watch YouTube videos with interactive Japanese subtitles. Click any word for instant definitions, grammar explanations, and JLPT level analysis. The platform automatically analyzes content difficulty to match your proficiency.
                  </p>
                </div>

                <div className="rounded-2xl bg-white p-8 shadow-lg ring-1 ring-gray-200">
                  <p className="text-lg leading-8 text-gray-700">
                    Every subtitle is fully interactive with rich dictionary entries, usage examples, and audio pronunciation. Toggle furigana, loop difficult segments, and navigate timestamps to focus on challenging sections without losing context.
                  </p>
                </div>

                <div className="rounded-2xl bg-white p-8 shadow-lg ring-1 ring-gray-200">
                  <p className="text-lg leading-8 text-gray-700">
                    Mine authentic sentences from real conversations and create context-rich flashcards in seconds. Track your comprehension over time with detailed analytics that show your progress across JLPT levels and grammar patterns.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

      </main>




    </div>
  )
}



