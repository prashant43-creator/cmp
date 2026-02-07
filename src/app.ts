#!/usr/bin/env node
import dotenv from "dotenv"
dotenv.config()

import chalk from "chalk";
import inquirer from "inquirer";
import fs from 'fs'
import path from 'path'
import {exec} from "child_process"
import { appBoilerplate, gatewayBoilerplate, interfaceBoilerplate, modelBoilerplate, packageBoilerplate, routerBoilerplate } from "./util/biolerplate";
import { promisify } from "util";
const log = console.log

const Exec = promisify(exec)

const validateService = (service: string)=>{
    if(!service || service.length === 0)
        throw new Error("Service name is requird")

    const regex = /^[a-zA-Z0-9-]+$/;
    const isValid = regex.test(service)
    
    if(!isValid)
        throw new Error("Space or any symbol not allowed in service name you can use -")

    return service.toLowerCase()
}

const exitApp = (msg: string | null = null)=>{
    const message = chalk.bgGreenBright.black.bold(msg || "👋 Good Bye !")
    log(message)
    process.exit(0)
}

const makeFolder = (path: string)=>{
    const isExist = fs.existsSync(path)

    if(isExist)
        throw new Error(`${path.split("\\").pop()} service already exists !`)

    fs.mkdirSync(path)
}

const copyFiles = (files: string[], inputPath: string, outputPath: string)=>{
    files.forEach((file)=>{
        fs.copyFileSync(
            path.join(`${inputPath}`, file),
            path.join(`${outputPath}`, file)
        )
    })
}

const getBiolerplate = (file: string, service: string)=>{
    if(file === ".router.ts")
        return routerBoilerplate(service)

    if(file === ".interface.ts")
        return interfaceBoilerplate(service)

    if(file === ".model.ts")
        return modelBoilerplate(service)

    return ""
}

const createFiles = (files: string[], service: string, srcPath: string)=>{
    files.forEach((file)=>{
        const filename = `${service}${file}`
        const filepath = path.join(srcPath, filename)
        fs.writeFileSync(filepath, getBiolerplate(file, service))
    })
}

const updateLastPort = (pipelinePath: string, newPort: number)=>{
    const envFilePath = path.join(pipelinePath, ".env")
    const envData = fs.readFileSync(envFilePath, "utf-8")
    const updatedPortString = envData.replace(
        /LAST_PORT\s*=\s*\d+/,
        `LAST_PORT = ${newPort}`
    )
    fs.writeFileSync(envFilePath, updatedPortString)
}

const createEnvForNewService = (pipelinePath: string, servicePath: string, newPort: number)=>{
    const pipelineEnvPath = path.join(pipelinePath, ".env")
    const newEnvPath = path.join(servicePath, ".env")
    const envData = fs.readFileSync(pipelineEnvPath, "utf-8")
    const stringChangedAfterPort = envData.replace(
        /PORT\s*=\s*\d+/,
        `PORT = ${newPort}`
    )
    const arr = stringChangedAfterPort.split("\n")
    const modifiedData = arr.map((item)=>{
        if(item.startsWith("LAST_PORT"))
            return null

        if(item.startsWith("SERVER"))
            return `SERVER = http://localhost:${newPort}\r`

        return item
    }).filter(Boolean)
    
    const finalData = modifiedData.join("\n")
    fs.writeFileSync(newEnvPath, finalData)
}

const createPackageForNewService = (service: string, servicePath: string)=>{
    const data = packageBoilerplate(service)
    const newPackagePath = path.join(servicePath, "package.json")
    fs.writeFileSync(newPackagePath, data)
}

const createDockerFileForNewService = (pipelinePath: string, servicePath: string, newPort: number)=>{
    const pipelineDockerFilePath = path.join(pipelinePath, "Dockerfile")
    const newDockerFilePath = path.join(servicePath, "Dockerfile")
    const dockerFileData = fs.readFileSync(pipelineDockerFilePath, "utf-8")
    const replacedWithDocker = dockerFileData.replace(
        /EXPOSE\s*\d+/,
        `EXPOSE ${newPort}`
    )
    fs.writeFileSync(newDockerFilePath, replacedWithDocker)
}

const getNewPort = (pipelinePath:string) => { 
      const envPath = path.join(pipelinePath, ".env")
      const envData = fs.readFileSync(envPath, "utf-8")
      const arr = envData.split("\n")
      const lastPortLine = arr.find((line)=>{
        return line.trimStart().startsWith("LAST_PORT")
      })

      const regExpForPortValue = /LAST_PORT\s*=\s*(\d+)/
      const lastPort = parseInt(lastPortLine?.match(regExpForPortValue)?.[1] as string)
      return lastPort+1
 }

 const addGateway = (gatewayPath:string, serviceName: string, newPort: number) => { 
        const data = gatewayBoilerplate(serviceName,newPort)
        const input = path.join(gatewayPath, "src","app.ts")
        fs.appendFileSync(input,data)
  }

  const addServer = async(gatewayPath:string, serviceName:string) => { 
      const main = path.resolve(gatewayPath, "../../")
      const inputPath = path.join(main, "src","servers.json")
      const {default: servers} = await import(inputPath)
      servers.push(serviceName)
      fs.writeFileSync(inputPath, JSON.stringify(servers, null, 2))
   }

const app = async ()=>{
    try {
        const welcomeMessage = chalk.bgMagenta.white.bold("---💥 Welcome team ! 💥---\n")
        log(welcomeMessage)
    
        const {service} = await inquirer.prompt({
            type: 'input',
            name: 'service',
            message: chalk.yellow('Enter service name || To exit app write :q\n')
        })

        if(service === ":q")
            exitApp()

        if(service === "pipeline")
            exitApp("Pipeline name not allowed")
    
        const serviceName = validateService(service)
        const currentDir = process.cwd()
        const appPath = __dirname
        const rootPath = currentDir
        const pipelinePath = path.resolve(appPath, "../")
        const gatewayPath = path.join(path.resolve(currentDir, "../"),"gateway")
        const servicePath = path.join(rootPath, serviceName)
        const srcPath = path.join(servicePath, "src")
        const appFilePath = path.join(srcPath, "app.ts")
        const filesListForCopy  = [
            "tsconfig.json"
        ]

        const filesListForCreate = [
            ".controller.ts",
            ".service.ts",
            ".model.ts",
            ".interface.ts",
            ".enum.ts",
            ".middleware.ts",
            ".dto.ts",
            ".router.ts"
        ]

        // Service folder
        makeFolder(servicePath)

        // Src folder inside service
        makeFolder(srcPath)

        // Creating app.ts
        const newPort = getNewPort(pipelinePath)
        fs.writeFileSync(appFilePath, appBoilerplate(serviceName, newPort), "utf-8")

        // Change last port in pipeline
        updateLastPort(pipelinePath, newPort)
        createEnvForNewService(pipelinePath, servicePath, newPort)
        createDockerFileForNewService(pipelinePath, servicePath, newPort)
        createPackageForNewService(serviceName, servicePath)

        // Copieng all required files for typescript
        copyFiles(filesListForCopy, pipelinePath, servicePath)

        // Creating required files for start coding
        createFiles(filesListForCreate, serviceName, srcPath)

        //Adding Gateway
         addGateway(gatewayPath, serviceName, newPort)

        //Adding server
        await addServer(gatewayPath,serviceName)

        log(chalk.bgGreen.black.bold(" 🚀 Installing dependencies... Please wait ⏳ "))
        await Exec("npm install", {cwd: servicePath})
        log(chalk.bgYellow.black.bold(`Success - ${serviceName} created successfully !`))
        log(chalk.green.bold(`🚀Browse service folder and write npm run dev`))
        exitApp()
    }
    catch(err)
    {
        if(err instanceof Error)
        {
            log(chalk.bgRed.white.bold(` 🛑 Error - ${err.message} \n`))
            app()
        }
    }
}

app()