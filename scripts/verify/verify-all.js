const { run } = require("hardhat");
const { loadDeployments } = require("../utils/deployments");
const { delay } = require("../utils/helpers");

async function verifyContract(name, address, constructorArgs = [], contractPath = null) {
  console.log(`\n🔍 Verifying ${name}...`);
  console.log(`   Address: ${address}`);
  
  try {
    const verifyArgs = {
      address: address,
      constructorArguments: constructorArgs
    };
    
    if (contractPath) {
      verifyArgs.contract = contractPath;
    }
    
    await run("verify:verify", verifyArgs);
    console.log(`   ✅ ${name} verified!`);
    return true;
  } catch (error) {
    if (error.message.includes("Already Verified")) {
      console.log(`   ✅ ${name} is already verified!`);
      return true;
    } else {
      console.log(`   ⚠️  ${name} verification failed:`, error.message);
      return false;
    }
  }
}

async function main() {
  console.log("\n🔍 Starting Full Contract Verification...\n");
  
  const network = await ethers.provider.getNetwork();
  const deployments = loadDeployments(network);
  
  if (Object.keys(deployments).length === 0) {
    console.log("❌ No deployments found for this network");
    process.exit(1);
  }
  
  console.log("📋 Found deployments:");
  for (const [name, data] of Object.entries(deployments)) {
    console.log(`   ${name}: ${data.address}`);
  }
  
  // Ждем перед верификацией
  console.log("\n⏳ Waiting 30 seconds for BscScan to index contracts...");
  await delay(30000);
  
  const results = [];
  
  // Верифицируем MockUSDT (только для testnet)
  if (deployments.MockUSDT) {
    const result = await verifyContract(
      "MockUSDT",
      deployments.MockUSDT.address,
      [],
      "contracts/mocks/MockUSDT.sol:MockUSDT"
    );
    results.push({ name: "MockUSDT", success: result });
  }
  
  // Верифицируем TokenContract
  if (deployments.TokenContract) {
    const result = await verifyContract(
      "TokenContract",
      deployments.TokenContract.address,
      deployments.TokenContract.constructorArgs || [],
      "contracts/TokenContract.sol:TokenContract"
    );
    results.push({ name: "TokenContract", success: result });
  }
  
  // Верифицируем SwapContract (implementation)
  if (deployments.SwapContract && deployments.SwapContract.implementation) {
    const result = await verifyContract(
      "SwapContract Implementation",
      deployments.SwapContract.implementation,
      [],
      "contracts/SwapContract.sol:SwapContract"
    );
    results.push({ name: "SwapContract Implementation", success: result });
    
    // Пробуем верифицировать proxy
    const proxyResult = await verifyContract(
      "SwapContract Proxy",
      deployments.SwapContract.address,
      []
    );
    results.push({ name: "SwapContract Proxy", success: proxyResult });
  }
  
  // Верифицируем StakingContract (implementation)
  if (deployments.StakingContract && deployments.StakingContract.implementation) {
    const result = await verifyContract(
      "StakingContract Implementation",
      deployments.StakingContract.implementation,
      [],
      "contracts/StakingContract.sol:StakingContract"
    );
    results.push({ name: "StakingContract Implementation", success: result });
    
    // Пробуем верифицировать proxy
    const proxyResult = await verifyContract(
      "StakingContract Proxy",
      deployments.StakingContract.address,
      []
    );
    results.push({ name: "StakingContract Proxy", success: proxyResult });
  }
  
  // Выводим результаты
  console.log("\n" + "=".repeat(50));
  console.log("📊 VERIFICATION SUMMARY");
  console.log("=".repeat(50));
  
  const successful = results.filter(r => r.success);
  const failed = results.filter(r => !r.success);
  
  if (successful.length > 0) {
    console.log("\n✅ Successfully verified:");
    successful.forEach(r => console.log(`   - ${r.name}`));
  }
  
  if (failed.length > 0) {
    console.log("\n⚠️  Failed to verify:");
    failed.forEach(r => console.log(`   - ${r.name}`));
  }
  
  const networkName = network.chainId === 56n ? "bscscan.com" : "testnet.bscscan.com";
  
  console.log("\n🔗 View contracts on BscScan:");
  for (const [name, data] of Object.entries(deployments)) {
    console.log(`   ${name}: https://${networkName}/address/${data.address}#code`);
  }
  
  if (failed.length > 0) {
    console.log("\n📝 Note: For proxy contracts, you may need to:");
    console.log("   1. Go to the proxy contract on BscScan");
    console.log("   2. Click 'More Options' -> 'Is this a proxy?'");
    console.log("   3. Verify the proxy relationship manually");
  }
  
  console.log("=".repeat(50) + "\n");
}

// Запуск скрипта
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });