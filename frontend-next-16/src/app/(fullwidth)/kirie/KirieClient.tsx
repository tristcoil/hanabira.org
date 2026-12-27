"use client";

// ssr:false must live in a Client Component (Next 15+).
import dynamic from "next/dynamic";

const KirieClient = dynamic(() => import("./diorama/Kirie"), { ssr: false });

export default KirieClient;
